import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { Geocoder } from '../src/modules/geocoding/geocoder.js';
import { MemoryGeocoder } from '../src/modules/geocoding/memory-geocoder.js';
import { enrollMfa } from './mfa-helper.js';

/**
 * Import et synchronisation des pièces (F31, R28) : fichier CSV depuis « Mes pièces », et route appelée par le
 * logiciel de stock du CHR avec un jeton. Une pièce n'est jamais retirée par un import ; une pièce déjà présente ne
 * reçoit que sa quantité et son prix. Ignoré sans base.
 */
type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type OwnPart = {
  id: string;
  name: string;
  quantity: number;
  price_cents: number | null;
  external_ref: string | null;
  visible: boolean;
  updated_at: string;
  contact_name: string;
};
type Report = {
  dry_run: boolean;
  created: number;
  updated: number;
  unchanged: number;
  ignored: number;
  rejected: number;
  errors: { line: number; external_ref: string | null; message: string }[];
  changes: { external_ref: string; action: string }[];
};

const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');
const PASSWORD = 'Mot de passe très solide 1!';

function randomSiret(): string {
  const digits = [
    1 + randomInt(9),
    ...Array.from({ length: 12 }, () => randomInt(10)),
  ];
  const sum = digits.reduce((total, digit, index) => {
    if (index % 2 === 0) {
      const doubled = digit * 2;
      return total + (doubled > 9 ? doubled - 9 : doubled);
    }
    return total + digit;
  }, 0);
  return [...digits, (10 - (sum % 10)) % 10].join('');
}

// Codes postaux réels des Yvelines, propres à ce fichier (géocodeur de test)
const postal = { saintGermain: '78100', mantes: '78200' };

describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Import et synchronisation des pièces (e2e)',
  () => {
    let app: INestApplication<App>;
    let legalIds: string[];
    let admin: Account;
    let chr: Account;
    let chrOrgId: string;
    let otherChr: Account;
    let otherChrOrgId: string;
    let tech: Account;
    let techOrgId: string;
    let token: string;
    const marker = randomUUID().slice(0, 8);

    const http = () => request(app.getHttpServer());
    const code = (res: request.Response) => (res.body as { code: string }).code;
    const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;

    async function register(prefix: string): Promise<Account> {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `${prefix}.${randomUUID()}@example.com`,
          password: PASSWORD,
          first_name: 'Camille',
          last_name: 'Martin',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      return {
        id: body.user.id,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    /** Dossier technicien déposé, et accepté sauf `accept: false`. */
    async function dossier(
      account: Account,
      structure: string | undefined,
      accept = true,
    ): Promise<{ profileId: string; organizationId: string }> {
      const created = await http()
        .post('/v1/me/technician-profile')
        .set(account.auth)
        .send({
          legal_name: `Service ${randomUUID().slice(0, 6)}`,
          siret: randomSiret(),
          address_line1: '4 rue des Artisans',
          postal_code: postal.mantes,
          city: 'Mantes-la-Jolie',
          ...(structure ? { structure } : {}),
        })
        .expect(201);
      const body = created.body as {
        id: string;
        organization: { id: string };
      };
      if (accept) {
        for (const [type, expiresOn] of [
          ['REGISTRATION', undefined],
          ['IDENTITY', nextYear],
          ['INSURANCE', nextYear],
        ] as const) {
          const req = http()
            .post('/v1/me/technician-profile/documents')
            .set(account.auth)
            .field('document_type', type);
          if (expiresOn) req.field('expires_on', expiresOn);
          await req
            .attach('file', PDF, {
              filename: `${type.toLowerCase()}.pdf`,
              contentType: 'application/pdf',
            })
            .expect(201);
        }
        await http()
          .post('/v1/me/technician-profile/submit')
          .set(account.auth)
          .expect(200);
        for (const action of ['start-review', 'accept'])
          await http()
            .post(`/v1/admin/technician-profiles/${body.id}/${action}`)
            .set(admin.auth)
            .send({})
            .expect(200);
      }
      return { profileId: body.id, organizationId: body.organization.id };
    }
    const settings = {
      address_line1: '2 rue au Pain',
      postal_code: postal.saintGermain,
      city: 'Saint-Germain-en-Laye',
      contact_name: 'Magasin technique',
      contact_phone: '01 30 00 00 00',
      default_condition: 'USED',
    };

    const importCsv = (
      auth: Auth,
      orgId: string,
      text: string,
      dryRun = false,
    ) =>
      http()
        .post(`/v1/organizations/${orgId}/spare-parts/import`)
        .query(dryRun ? { dry_run: 'true' } : {})
        .set(auth)
        .attach('file', Buffer.from(text, 'utf8'), {
          filename: 'stock.csv',
          contentType: 'text/csv',
        });

    const own = async (auth: Auth, orgId: string) =>
      (
        (
          await http()
            .get(`/v1/organizations/${orgId}/spare-parts`)
            .query({ limit: 100 })
            .set(auth)
            .expect(200)
        ).body as { items: OwnPart[] }
      ).items;

    const sync = (bearer: string, body: unknown) =>
      http()
        .post('/v1/spare-parts/sync')
        .set({ Authorization: `Bearer ${bearer}` })
        .send(body as object);

    const found = async (auth: Auth, q: string) =>
      (
        (
          await http()
            .get('/v1/spare-parts')
            .query({ q, limit: 100 })
            .set(auth)
            .expect(200)
        ).body as { items: { id: string; name: string }[] }
      ).items;

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      const geocoder = app.get(Geocoder) as MemoryGeocoder;
      geocoder.register(postal.saintGermain, {
        latitude: 48.8989,
        longitude: 2.0938,
      });
      geocoder.register(postal.mantes, {
        latitude: 48.9908,
        longitude: 1.7167,
      });

      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
      admin = await register('sync.admin');
      await enrollMfa(http, admin.auth);
      const prisma = app.get(PrismaService);
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });

      chr = await register('sync.chr');
      ({ organizationId: chrOrgId } = await dossier(chr, 'CHR'));
      otherChr = await register('sync.other');
      ({ organizationId: otherChrOrgId } = await dossier(otherChr, 'CHR'));
      tech = await register('sync.tech');
      ({ organizationId: techOrgId } = await dossier(tech, undefined));
    });

    afterAll(async () => {
      await app.close();
    });

    it('import d’un fichier : aperçu, création, réimport sans effet, quantité et prix seuls, quantité 0 masquée', async () => {
      const file =
        'Réf interne;Désignation;Marque;État;Qté;Prix\n' +
        `A-1;Thermostat ${marker};Rational;neuf;3;12,50\n` +
        `A-2;Joint ${marker};;;1;\n`;
      // Sans réglages, rien n'est créé : lieu de retrait et contact manquent
      expect(
        code(await importCsv(chr.auth, chrOrgId, file, true).expect(409)),
      ).toBe('import_settings_required');
      expect(
        (
          await http()
            .get(`/v1/organizations/${chrOrgId}/spare-parts/integration`)
            .set(chr.auth)
            .expect(200)
        ).body,
      ).toMatchObject({ settings: null, token: null, max_items_per_call: 200 });
      const saved = await http()
        .put(`/v1/organizations/${chrOrgId}/spare-parts/integration`)
        .set(chr.auth)
        .send(settings)
        .expect(200);
      expect(saved.body).toMatchObject({
        settings: { ...settings, located: true },
      });

      // Une pièce saisie à la main n'est jamais touchée
      await http()
        .post(`/v1/organizations/${chrOrgId}/spare-parts`)
        .set(chr.auth)
        .set('Idempotency-Key', randomUUID())
        .send({
          name: `Manuelle ${marker}`,
          condition: 'NEW',
          quantity: 1,
          address_line1: '2 rue au Pain',
          postal_code: postal.saintGermain,
          city: 'Saint-Germain-en-Laye',
          contact_name: 'Accueil',
          contact_phone: '01 30 00 00 01',
        })
        .expect(201);

      const preview = (
        await importCsv(chr.auth, chrOrgId, file, true).expect(200)
      ).body as Report;
      expect(preview).toMatchObject({ dry_run: true, created: 2, rejected: 0 });
      expect(await own(chr.auth, chrOrgId)).toHaveLength(1);

      const done = (await importCsv(chr.auth, chrOrgId, file).expect(200))
        .body as Report;
      expect(done).toMatchObject({ dry_run: false, created: 2, updated: 0 });
      let parts = await own(chr.auth, chrOrgId);
      const a1 = parts.find((p) => p.external_ref === 'A-1')!;
      const a2 = parts.find((p) => p.external_ref === 'A-2')!;
      expect(a1).toMatchObject({
        name: `Thermostat ${marker}`,
        quantity: 3,
        price_cents: 1250,
        contact_name: 'Magasin technique',
        visible: true,
      });
      expect(a2).toMatchObject({ price_cents: null });
      expect(
        (await found(tech.auth, `Thermostat ${marker}`)).map((p) => p.id),
      ).toEqual([a1.id]);

      // Même fichier : rien n'est réécrit (l'ordre « récentes d'abord » ne bouge pas)
      expect(
        (await importCsv(chr.auth, chrOrgId, file).expect(200)).body as Report,
      ).toMatchObject({ created: 0, updated: 0, unchanged: 2 });
      expect(
        (await own(chr.auth, chrOrgId)).find((p) => p.id === a1.id)!.updated_at,
      ).toBe(a1.updated_at);

      // Pièce existante : quantité et prix seulement ; quantité 0 = épuisée, plus visible des autres
      const second = (
        await importCsv(
          chr.auth,
          chrOrgId,
          `ref_interne;nom;quantite;prix\nA-1;Autre nom;0;15\nA-2;;4;\n`,
        ).expect(200)
      ).body as Report;
      expect(second).toMatchObject({ updated: 2, created: 0, rejected: 0 });
      parts = await own(chr.auth, chrOrgId);
      expect(parts.find((p) => p.id === a1.id)).toMatchObject({
        name: `Thermostat ${marker}`,
        quantity: 0,
        price_cents: 1500,
        visible: false,
      });
      expect(await found(tech.auth, `Thermostat ${marker}`)).toEqual([]);
      await http().get(`/v1/spare-parts/${a1.id}`).set(tech.auth).expect(404);
      await http()
        .get(`/v1/spare-parts/${a1.id}/contact`)
        .set(tech.auth)
        .expect(404);
      // Retour en stock (à la main ici) : de nouveau visible
      await http()
        .patch(`/v1/organizations/${chrOrgId}/spare-parts/${a1.id}`)
        .set(chr.auth)
        .send({ quantity: 2 })
        .expect(200);
      expect(
        (await found(tech.auth, `Thermostat ${marker}`)).map((p) => p.id),
      ).toEqual([a1.id]);

      // Pièce retirée à la main : l'import la laisse retirée
      await http()
        .post(`/v1/organizations/${chrOrgId}/spare-parts/${a2.id}/withdraw`)
        .set(chr.auth)
        .expect(204);
      expect(
        (
          await importCsv(
            chr.auth,
            chrOrgId,
            'ref_interne;quantite\nA-2;9\n',
          ).expect(200)
        ).body as Report,
      ).toMatchObject({ ignored: 1, updated: 0 });

      // Erreurs ligne par ligne : référence en double, nouvelle pièce sans nom
      const refused = (
        await importCsv(
          chr.auth,
          chrOrgId,
          'ref_interne;nom;quantite\nD-1;X;1\nD-1;Y;2\nN-1;;1\n',
        ).expect(200)
      ).body as Report;
      expect(refused).toMatchObject({ created: 0, rejected: 3 });
      expect(refused.errors.map((e) => [e.line, e.message])).toEqual([
        [2, 'Référence interne en double'],
        [3, 'Référence interne en double'],
        [4, 'Nom obligatoire pour une nouvelle pièce'],
      ]);

      expect(
        code(
          await http()
            .post(`/v1/organizations/${chrOrgId}/spare-parts/import`)
            .set(chr.auth)
            .attach('file', Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14]), {
              filename: 'stock.xlsx',
            })
            .expect(422),
        ),
      ).toBe('unsupported_file_type');
      expect(
        code(
          await importCsv(chr.auth, chrOrgId, 'nom;prix\nA;1\n').expect(422),
        ),
      ).toBe('missing_columns');
    });

    it('import de 2 000 lignes, puis toutes les quantités changées', async () => {
      const lines = (quantity: (index: number) => number) =>
        'ref_interne;nom;marque;quantite;prix\n' +
        Array.from(
          { length: 2000 },
          (_, index) =>
            `BULK-${index};Pièce ${index} ${marker};Marque ${index % 7};${quantity(index)};${index % 50},90`,
        ).join('\n');
      const started = Date.now();
      expect(
        (
          await importCsv(
            chr.auth,
            chrOrgId,
            lines(() => 1),
          ).expect(200)
        ).body as Report,
      ).toMatchObject({ created: 2000, rejected: 0 });
      expect(
        (
          await importCsv(
            chr.auth,
            chrOrgId,
            lines((i) => (i % 5) + 2),
          ).expect(200)
        ).body as Report,
      ).toMatchObject({ created: 0, updated: 2000, rejected: 0 });
      expect(Date.now() - started).toBeLessThan(20_000);
      // Mes pièces : paginées, avec une recherche dans son stock (référence interne comprise)
      const page = (
        await http()
          .get(`/v1/organizations/${chrOrgId}/spare-parts`)
          .query({ q: 'bulk-1999' })
          .set(chr.auth)
          .expect(200)
      ).body as { items: OwnPart[]; total: number };
      expect(page.total).toBe(1);
      expect(page.items[0]).toMatchObject({
        external_ref: 'BULK-1999',
        quantity: 6,
      });
      const first = (
        await http()
          .get(`/v1/organizations/${chrOrgId}/spare-parts`)
          .set(chr.auth)
          .expect(200)
      ).body as { items: OwnPart[]; total: number };
      expect(first.items).toHaveLength(20);
      expect(first.total).toBeGreaterThanOrEqual(2000);
    }, 60_000);

    it('jeton de synchronisation : montré une fois, valable sur la seule route de synchronisation', async () => {
      expect(
        code(
          await http()
            .post(
              `/v1/organizations/${otherChrOrgId}/spare-parts/integration/token`,
            )
            .set(otherChr.auth)
            .expect(409),
        ),
      ).toBe('import_settings_required');

      const created = await http()
        .post(`/v1/organizations/${chrOrgId}/spare-parts/integration/token`)
        .set(chr.auth)
        .expect(201);
      token = (created.body as { token: string }).token;
      expect(token).toMatch(/^kitchn_sp_[A-Za-z0-9_-]{43}$/);
      const info = (
        await http()
          .get(`/v1/organizations/${chrOrgId}/spare-parts/integration`)
          .set(chr.auth)
          .expect(200)
      ).body as { token: { hint: string; last_used_at: string | null } };
      expect(info.token).toMatchObject({
        hint: token.slice(-4),
        last_used_at: null,
      });
      expect(JSON.stringify(info)).not.toContain(token);

      const report = (
        await sync(token, {
          items: [
            {
              external_ref: 'API-1',
              name: `Moteur ${marker}`,
              quantity: 3,
              price_cents: 1000,
            },
            { external_ref: 'API-2', quantity: 'beaucoup' },
          ],
        }).expect(200)
      ).body as Report;
      expect(report).toMatchObject({ created: 1, rejected: 1 });
      expect(report.errors[0]).toMatchObject({
        line: 2,
        external_ref: 'API-2',
      });
      const apiPart = (await own(chr.auth, chrOrgId)).find(
        (p) => p.external_ref === 'API-1',
      )!;
      expect(apiPart).toMatchObject({ quantity: 3, price_cents: 1000 });
      expect(
        (
          (
            await http()
              .get(`/v1/organizations/${chrOrgId}/spare-parts/integration`)
              .set(chr.auth)
              .expect(200)
          ).body as { token: { last_used_at: string | null } }
        ).token.last_used_at,
      ).not.toBeNull();

      // Le jeton n'ouvre aucune autre route ; la session d'un utilisateur n'ouvre pas la synchronisation
      await http()
        .get(`/v1/organizations/${chrOrgId}/spare-parts`)
        .set({ Authorization: `Bearer ${token}` })
        .expect(401);
      await http()
        .get('/v1/spare-parts')
        .set({ Authorization: `Bearer ${token}` })
        .expect(401);
      expect(
        code(
          await http()
            .post('/v1/spare-parts/sync')
            .set(chr.auth)
            .send({ items: [{ external_ref: 'X', quantity: 1 }] })
            .expect(401),
        ),
      ).toBe('invalid_sync_token');
      await http().post('/v1/spare-parts/sync').send({ items: [] }).expect(401);
      expect(code(await sync(token, { items: [] }).expect(422))).toBe(
        'validation_error',
      );
      await sync(token, {
        items: [{ external_ref: 'X', quantity: 1 }],
        organization_id: otherChrOrgId,
      }).expect(422);

      // Un autre CHR : même référence, pièces distinctes ; il ne voit ni ne modifie celles du premier
      await http()
        .put(`/v1/organizations/${otherChrOrgId}/spare-parts/integration`)
        .set(otherChr.auth)
        .send(settings)
        .expect(200);
      const otherToken = (
        (
          await http()
            .post(
              `/v1/organizations/${otherChrOrgId}/spare-parts/integration/token`,
            )
            .set(otherChr.auth)
            .expect(201)
        ).body as { token: string }
      ).token;
      expect(
        (
          await sync(otherToken, {
            items: [{ external_ref: 'API-1', name: 'Autre', quantity: 9 }],
          }).expect(200)
        ).body as Report,
      ).toMatchObject({ created: 1, updated: 0 });
      expect(
        (await own(chr.auth, chrOrgId)).find((p) => p.id === apiPart.id)!
          .quantity,
      ).toBe(3);
      await http()
        .get(`/v1/organizations/${chrOrgId}/spare-parts/integration`)
        .set(otherChr.auth)
        .expect(404);
      await http()
        .post(`/v1/organizations/${chrOrgId}/spare-parts/import`)
        .set(otherChr.auth)
        .attach(
          'file',
          Buffer.from('ref_interne;quantite\nAPI-1;0\n'),
          'stock.csv',
        )
        .expect(404);

      // Seul le service technique d'un CHR importe
      expect(
        code(
          await http()
            .get(`/v1/organizations/${techOrgId}/spare-parts/integration`)
            .set(tech.auth)
            .expect(409),
        ),
      ).toBe('spare_parts_chr_only');

      // Nouveau jeton : l'ancien ne vaut plus rien ; révocation
      const renewed = (
        (
          await http()
            .post(`/v1/organizations/${chrOrgId}/spare-parts/integration/token`)
            .set(chr.auth)
            .expect(201)
        ).body as { token: string }
      ).token;
      expect(
        code(
          await sync(token, {
            items: [{ external_ref: 'API-1', quantity: 1 }],
          }).expect(401),
        ),
      ).toBe('invalid_sync_token');
      await sync(renewed, {
        items: [{ external_ref: 'API-1', quantity: 2 }],
      }).expect(200);
      // Corps de plus de 100 Ko : refusé au format d'erreur habituel (envoyer par lots)
      expect(
        code(
          await sync(renewed, {
            items: [
              {
                external_ref: 'BIG',
                name: 'x',
                quantity: 1,
                description: 'x'.repeat(120_000),
              },
            ],
          }).expect(413),
        ),
      ).toBe('payload_too_large');
      await http()
        .delete(`/v1/organizations/${chrOrgId}/spare-parts/integration/token`)
        .set(chr.auth)
        .expect(204);
      await sync(renewed, {
        items: [{ external_ref: 'API-1', quantity: 1 }],
      }).expect(401);
      expect(
        (await own(chr.auth, chrOrgId)).find((p) => p.id === apiPart.id)!
          .quantity,
      ).toBe(2);

      // Compte du créateur suspendu : jeton refusé ; organisation suspendue : refus explicite
      await http()
        .post(`/v1/admin/users/${otherChr.id}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Contrôle du compte' })
        .expect(200);
      await sync(otherToken, {
        items: [{ external_ref: 'API-1', quantity: 1 }],
      }).expect(401);
      await http()
        .post(`/v1/admin/users/${otherChr.id}/reactivate`)
        .set(admin.auth)
        .send({ reason: 'Contrôle terminé' })
        .expect(200);
      await sync(otherToken, {
        items: [{ external_ref: 'API-1', quantity: 8 }],
      }).expect(200);
      await http()
        .post(`/v1/admin/organizations/${otherChrOrgId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Contrôle de l’organisation' })
        .expect(200);
      expect(
        code(
          await sync(otherToken, {
            items: [{ external_ref: 'API-1', quantity: 1 }],
          }).expect(403),
        ),
      ).toBe('organization_suspended');
    });
  },
);
