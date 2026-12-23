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
import { temporaryPassword } from '../src/modules/technicians/technician-team.service.js';
import { enrollMfa } from './mfa-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth; email?: string };
type Member = Account & { profileId: string; email: string };
type TeamTechnician = {
  technician_profile_id: string;
  user_id: string;
  role: string;
  verification_status: string;
  provisional_account: boolean;
  online: boolean;
  active_missions: number;
  allowed_actions: string[];
};
type Credentials = {
  technician: TeamTechnician;
  temporary_password: string;
};
type Offer = {
  id: string;
  status: string;
  service_request_id: string;
  place: Record<string, string | null>;
};
type TeamOffer = {
  offer: Offer;
  recipients: {
    offer_id: string;
    technician_profile_id: string;
    online: boolean;
  }[];
};
type Assignment = {
  id: string;
  technician_user_id: string;
  allowed_actions: string[];
};
type TeamAssignment = Assignment & {
  technician: { technician_profile_id: string };
  reassign_candidates: { technician_profile_id: string }[];
};

const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');
const PASSWORD = 'Mot de passe très solide 1!';

/** SIRET valide aléatoire (clé de Luhn), pour des tests rejouables sur une base partagée. */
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

const randomPostalCode = (department: string) =>
  `${department}${String(100 + randomInt(800)).padStart(3, '0')}`;

/**
 * Équipes techniciennes (R14) : société de réparation ou CHR, comptes créés par le propriétaire avec un mot de
 * passe provisoire, propositions reçues par chaque technicien et vues par le propriétaire, acceptation pour un
 * technicien, réaffectation avant le départ, retrait, décisions de l'administration suivies par l'équipe.
 * Établissement à Versailles, équipe au Chesnay (~2 km). Ignoré sans base.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Équipes techniciennes (e2e)',
  () => {
    let app: INestApplication<App>;
    let legalIds: string[];
    let admin: Account;
    let client: Account;
    let owner: Account;
    let ownerProfileId: string;
    let teamOrgId: string;
    let independent: Account;
    let independentOrgId: string;
    let alice: Member;
    let bruno: Member;
    let typeId: string;
    let establishmentId: string;
    let libraryId: string;
    let requestId: string;
    let assignmentId: string;
    let aliceOfferId: string;
    let brunoOfferId: string;

    const postal = {
      versailles: randomPostalCode('78'),
      chesnay: randomPostalCode('78'),
    };
    const http = () => request(app.getHttpServer());
    const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;
    const code = (res: request.Response) => (res.body as { code: string }).code;

    async function register(prefix: string): Promise<Account> {
      const email = `${prefix}.${randomUUID()}@example.com`;
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email,
          password: PASSWORD,
          first_name: 'Camille',
          last_name: 'Martin',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      return {
        id: body.user.id,
        email,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    async function login(email: string, password: string): Promise<Auth> {
      const res = await http()
        .post('/v1/auth/login')
        .send({ email, password })
        .expect(200);
      return {
        Authorization: `Bearer ${(res.body as { access_token: string }).access_token}`,
      };
    }

    /** Dossier d'organisation technicienne déposé et validé ; renvoie le profil et l'organisation. */
    async function dossier(
      account: Account,
      structure: string | undefined,
      decision: { action: string; reason?: string } = { action: 'accept' },
    ): Promise<{ profileId: string; organizationId: string }> {
      const profile = await http()
        .post('/v1/me/technician-profile')
        .set(account.auth)
        .send({
          legal_name: `Équipe ${randomUUID().slice(0, 6)}`,
          siret: randomSiret(),
          address_line1: '4 rue des Artisans',
          postal_code: postal.chesnay,
          city: 'Le Chesnay',
          ...(structure ? { structure } : {}),
        })
        .expect(201);
      const body = profile.body as {
        id: string;
        organization: { id: string; technician_structure: string };
      };
      expect(body.organization.technician_structure).toBe(
        structure ?? 'INDEPENDENT',
      );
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
      await http()
        .post(`/v1/admin/technician-profiles/${body.id}/start-review`)
        .set(admin.auth)
        .send({})
        .expect(200);
      await http()
        .post(`/v1/admin/technician-profiles/${body.id}/${decision.action}`)
        .set(admin.auth)
        .send(decision.reason ? { reason: decision.reason } : {})
        .expect(200);
      return { profileId: body.id, organizationId: body.organization.id };
    }

    /** Compétence, zone, disponibilité et mise en ligne d'un technicien. */
    async function equip(auth: Auth): Promise<void> {
      await http()
        .put('/v1/me/technician-profile/skills')
        .set(auth)
        .send({ category_ids: [], equipment_type_ids: [typeId] })
        .expect(200);
      await http()
        .put('/v1/me/technician-profile/service-area')
        .set(auth)
        .send({
          address_line1: '4 rue des Artisans',
          postal_code: postal.chesnay,
          city: 'Le Chesnay',
          radius_km: 8,
        })
        .expect(200);
      await http()
        .put('/v1/me/technician-profile/availability')
        .set(auth)
        .send({ is_available: true, weekly_hours: [] })
        .expect(200);
      await http()
        .put('/v1/me/technician-profile/online-status')
        .set(auth)
        .send({ online: true })
        .expect(200);
    }

    const team = async () =>
      (
        (
          await http()
            .get(`/v1/organizations/${teamOrgId}/technicians`)
            .set(owner.auth)
            .expect(200)
        ).body as { items: TeamTechnician[] }
      ).items;

    const notifications = async (auth: Auth, type: string) =>
      (
        (
          await http()
            .get('/v1/me/notifications')
            .query({ limit: 100 })
            .set(auth)
            .expect(200)
        ).body as { items: { type: string; body: string }[] }
      ).items.filter((item) => item.type === type);

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      const geocoder = app.get(Geocoder) as MemoryGeocoder;
      geocoder.register(postal.versailles, {
        latitude: 48.8049,
        longitude: 2.1204,
      });
      geocoder.register(postal.chesnay, {
        latitude: 48.8222,
        longitude: 2.1226,
      });

      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
      admin = await register('team.admin');
      await enrollMfa(http, admin.auth);
      const prisma = app.get(PrismaService);
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });
      const tree = (
        await http().get('/v1/catalog/categories').set(admin.auth).expect(200)
      ).body as { name: string; children: { id: string; name: string }[] }[];
      const cooking = tree
        .find((root) => root.name === 'Chaud')!
        .children.find((child) => child.name === 'Cuisson')!;
      typeId = (
        (
          await http()
            .post('/v1/admin/catalog/equipment-types')
            .set(admin.auth)
            .send({
              category_id: cooking.id,
              name: `Four équipe ${randomUUID().slice(0, 8)}`,
            })
            .expect(201)
        ).body as { id: string }
      ).id;

      client = await register('team.client');
      const organization = await http()
        .post('/v1/organizations')
        .set(client.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Brasserie de Versailles' })
        .expect(201);
      const establishment = await http()
        .post(
          `/v1/organizations/${(organization.body as { id: string }).id}/establishments`,
        )
        .set(client.auth)
        .send({
          name: 'Brasserie du Port',
          address_line1: '1 quai de la Fosse',
          postal_code: postal.versailles,
          city: 'Versailles',
          contact_name: 'Léa Bernard',
          contact_phone: '0102030405',
        })
        .expect(201);
      establishmentId = (establishment.body as { id: string }).id;
      libraryId = (
        (
          await http()
            .post(`/v1/establishments/${establishmentId}/libraries`)
            .set(client.auth)
            .send({ name: 'Cuisine' })
            .expect(201)
        ).body as { id: string }
      ).id;

      owner = await register('team.owner');
      ({ profileId: ownerProfileId, organizationId: teamOrgId } = await dossier(
        owner,
        'COMPANY',
      ));
      independent = await register('team.independent');
      ({ organizationId: independentOrgId } = await dossier(
        independent,
        undefined,
      ));
    });

    afterAll(async () => {
      // Base partagée : nos techniciens ne reçoivent plus les demandes des autres passages
      for (const tech of [alice, bruno].filter(Boolean))
        await http()
          .put('/v1/me/technician-profile/availability')
          .set(tech.auth)
          .send({ is_available: false, weekly_hours: [] });
      await app.close();
    });

    it('mot de passe provisoire : 16 caractères lisibles, en 4 groupes, différent à chaque fois', () => {
      const first = temporaryPassword();
      expect(first).toMatch(
        /^[A-HJ-NP-Za-km-z2-9]{4}(-[A-HJ-NP-Za-km-z2-9]{4}){3}$/,
      );
      expect(temporaryPassword()).not.toBe(first);
    });

    it('inscription : CHR et société acceptés, structure inconnue refusée ; un même SIRET pour un client et une équipe', async () => {
      const chr = await register('team.chr');
      const siret = randomSiret();
      await http()
        .post('/v1/organizations')
        .set(chr.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Hôtel du Port', siret })
        .expect(201);
      const profile = await http()
        .post('/v1/me/technician-profile')
        .set(chr.auth)
        .send({
          legal_name: 'Hôtel du Port, service technique',
          siret,
          address_line1: '2 quai de la Fosse',
          postal_code: postal.versailles,
          city: 'Versailles',
          structure: 'CHR',
        })
        .expect(201);
      expect(
        (profile.body as { organization: { technician_structure: string } })
          .organization.technician_structure,
      ).toBe('CHR');
      const other = await register('team.other');
      await http()
        .post('/v1/me/technician-profile')
        .set(other.auth)
        .send({
          legal_name: 'Inconnu',
          siret: randomSiret(),
          address_line1: '2 rue',
          postal_code: postal.versailles,
          city: 'Versailles',
          structure: 'FRANCHISE',
        })
        .expect(422);
    });

    it('le propriétaire crée les comptes de son équipe ; un indépendant et un membre ne le peuvent pas', async () => {
      const add = (orgId: string, auth: Auth, email: string) =>
        http()
          .post(`/v1/organizations/${orgId}/technicians`)
          .set(auth)
          .send({ first_name: 'Alice', last_name: 'Durand', email });
      const aliceEmail = `team.alice.${randomUUID()}@example.com`;
      const created = (await add(teamOrgId, owner.auth, aliceEmail).expect(201))
        .body as Credentials;
      expect(created.technician).toMatchObject({
        role: 'MEMBER',
        verification_status: 'ACCEPTED',
        provisional_account: true,
        allowed_actions: ['reset_password', 'remove'],
      });
      expect(created.temporary_password).toHaveLength(19);
      alice = {
        id: created.technician.user_id,
        profileId: created.technician.technician_profile_id,
        email: aliceEmail,
        auth: await login(aliceEmail, created.temporary_password),
      };
      // Le mot de passe provisoire n'est écrit nulle part en clair (journal d'audit compris)
      const logs = (
        await http()
          .get('/v1/admin/audit-logs')
          .query({ action: 'team_technician.added', limit: 100 })
          .set(admin.auth)
          .expect(200)
      ).body as { items: { resource_id: string | null }[] };
      const mine = logs.items.filter(
        (log) => log.resource_id === alice.profileId,
      );
      expect(mine).toHaveLength(1);
      expect(JSON.stringify(mine)).not.toContain(created.temporary_password);

      // Adresse déjà utilisée
      expect(
        code(await add(teamOrgId, owner.auth, aliceEmail).expect(409)),
      ).toBe('email_taken');
      // Un indépendant travaille seul
      expect(
        code(
          await add(
            independentOrgId,
            independent.auth,
            `team.x.${randomUUID()}@example.com`,
          ).expect(409),
        ),
      ).toBe('independent_technician_single_member');
      // Un membre ne gère pas l'équipe ; un autre utilisateur n'y a pas accès
      await http()
        .get(`/v1/organizations/${teamOrgId}/technicians`)
        .set(alice.auth)
        .expect(403);
      await http()
        .get(`/v1/organizations/${teamOrgId}/technicians`)
        .set(independent.auth)
        .expect(404);
      // L'invitation classique est réservée aux organisations clientes
      expect(
        code(
          await http()
            .post(`/v1/organizations/${teamOrgId}/invitations`)
            .set(owner.auth)
            .send({
              email: `team.inv.${randomUUID()}@example.com`,
              role: 'TECHNICIAN_MEMBER',
            })
            .expect(409),
        ),
      ).toBe('technician_team_uses_accounts');

      const brunoEmail = `team.bruno.${randomUUID()}@example.com`;
      const second = (await add(teamOrgId, owner.auth, brunoEmail).expect(201))
        .body as Credentials;
      bruno = {
        id: second.technician.user_id,
        profileId: second.technician.technician_profile_id,
        email: brunoEmail,
        auth: await login(brunoEmail, second.temporary_password),
      };
      const list = await team();
      expect(list.map((item) => item.role)).toEqual([
        'OWNER',
        'MEMBER',
        'MEMBER',
      ]);
      expect(list[0]).toMatchObject({
        technician_profile_id: ownerProfileId,
        allowed_actions: [],
      });
    });

    it('dossier en complément demandé : le technicien ajouté suit, motif compris ; dossier refusé : ajout impossible', async () => {
      const add = (orgId: string, auth: Auth) =>
        http()
          .post(`/v1/organizations/${orgId}/technicians`)
          .set(auth)
          .send({
            first_name: 'Chloé',
            last_name: 'Petit',
            email: `team.chloe.${randomUUID()}@example.com`,
          });
      const pending = await register('team.pending');
      const changes = await dossier(pending, 'COMPANY', {
        action: 'request-changes',
        reason: 'Attestation d’assurance illisible',
      });
      const created = (
        await add(changes.organizationId, pending.auth).expect(201)
      ).body as Credentials;
      expect(created.technician.verification_status).toBe('CHANGES_REQUESTED');

      const refused = await register('team.refused');
      const closed = await dossier(refused, 'CHR', {
        action: 'refuse',
        reason: 'Entreprise radiée',
      });
      expect(
        code(await add(closed.organizationId, refused.auth).expect(409)),
      ).toBe('technician_dossier_closed');
    });

    it('compte provisoire : seulement le changement de mot de passe, puis tout le reste', async () => {
      const me = await http().get('/v1/me').set(alice.auth).expect(200);
      expect(me.body).toMatchObject({ provisional_account: true });
      expect(
        code(
          await http()
            .get('/v1/me/technician-profile')
            .set(alice.auth)
            .expect(403),
        ),
      ).toBe('password_change_required');
      await http().get('/v1/me/organizations').set(alice.auth).expect(200);

      // Mot de passe perdu avant la première connexion : le propriétaire en génère un autre, les sessions tombent
      const renewed = (
        await http()
          .post(
            `/v1/organizations/${teamOrgId}/technicians/${alice.profileId}/temporary-password`,
          )
          .set(owner.auth)
          .expect(200)
      ).body as Credentials;
      await http().get('/v1/me').set(alice.auth).expect(401);
      alice.auth = await login(alice.email, renewed.temporary_password);

      await http()
        .post('/v1/me/password')
        .set(alice.auth)
        .send({
          current_password: renewed.temporary_password,
          new_password: PASSWORD,
        })
        .expect(204);
      alice.auth = await login(alice.email, PASSWORD);
      expect(
        (await http().get('/v1/me').set(alice.auth).expect(200)).body,
      ).toMatchObject({ provisional_account: false });
      // Mot de passe choisi : le propriétaire ne peut plus le remplacer
      expect(
        code(
          await http()
            .post(
              `/v1/organizations/${teamOrgId}/technicians/${alice.profileId}/temporary-password`,
            )
            .set(owner.auth)
            .expect(409),
        ),
      ).toBe('password_already_chosen');
    });

    it('le dossier d’un technicien d’équipe est celui de la société : rien à déposer lui-même', async () => {
      // Bruno : nouveau mot de passe provisoire, puis le sien
      const reset = (
        await http()
          .post(
            `/v1/organizations/${teamOrgId}/technicians/${bruno.profileId}/temporary-password`,
          )
          .set(owner.auth)
          .expect(200)
      ).body as Credentials;
      bruno.auth = await login(bruno.email, reset.temporary_password);
      await http()
        .post('/v1/me/password')
        .set(bruno.auth)
        .send({
          current_password: reset.temporary_password,
          new_password: PASSWORD,
        })
        .expect(204);
      bruno.auth = await login(bruno.email, PASSWORD);

      const profile = (
        await http()
          .get('/v1/me/technician-profile')
          .set(alice.auth)
          .expect(200)
      ).body as {
        team_member: boolean;
        verification_status: string;
        allowed_actions: string[];
        compliance: { can_operate: boolean };
      };
      expect(profile).toMatchObject({
        team_member: true,
        verification_status: 'ACCEPTED',
        allowed_actions: [],
        compliance: expect.objectContaining({ can_operate: true }),
      });
      expect(
        code(
          await http()
            .post('/v1/me/technician-profile/submit')
            .set(alice.auth)
            .expect(409),
        ),
      ).toBe('team_member_profile_managed');
      // L'administration décide sur le dossier de la société, pas sur celui d'un membre
      expect(
        code(
          await http()
            .post(`/v1/admin/technician-profiles/${alice.profileId}/suspend`)
            .set(admin.auth)
            .send({ reason: 'Test' })
            .expect(409),
        ),
      ).toBe('team_member_profile_managed');
      await equip(alice.auth);
      await equip(bruno.auth);
    });

    it('chacun reçoit la demande ; le propriétaire la voit une fois et l’accepte pour un technicien', async () => {
      const equipmentId = (
        (
          await http()
            .post(`/v1/libraries/${libraryId}/equipment`)
            .set(client.auth)
            .send({
              equipment_type_id: typeId,
              name: 'Four',
              thermal_class: 'HOT',
            })
            .expect((res) => {
              if (res.status !== 201) throw new Error(JSON.stringify(res.body));
            })
        ).body as { id: string }
      ).id;
      const draft = await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(client.auth)
        .send({
          equipment_id: equipmentId,
          urgency: 'URGENT',
          description: 'Le four ne chauffe plus',
        })
        .expect((res) => {
          if (res.status !== 201) throw new Error(JSON.stringify(res.body));
        });
      requestId = (draft.body as { id: string }).id;
      await http()
        .post(`/v1/service-requests/${requestId}/submit`)
        .set(client.auth)
        .expect(200);

      const mine = async (auth: Auth, status = 'PENDING') =>
        (
          (
            await http()
              .get('/v1/me/offers')
              .query({ status, limit: 100 })
              .set(auth)
              .expect(200)
          ).body as { items: Offer[] }
        ).items.filter((offer) => offer.service_request_id === requestId);
      const [aliceOffer] = await mine(alice.auth);
      const [brunoOffer] = await mine(bruno.auth);
      expect(aliceOffer).toBeDefined();
      expect(brunoOffer).toBeDefined();
      aliceOfferId = aliceOffer!.id;
      brunoOfferId = brunoOffer!.id;

      // Un collègue ne lit ni n'accepte la proposition d'un autre
      await http()
        .get(`/v1/offers/${aliceOfferId}`)
        .set(bruno.auth)
        .expect(404);
      await http()
        .post(`/v1/offers/${aliceOfferId}/accept`)
        .set(bruno.auth)
        .expect(404);

      const offers = (
        (
          await http()
            .get(`/v1/organizations/${teamOrgId}/team-offers`)
            .set(owner.auth)
            .expect(200)
        ).body as { items: TeamOffer[] }
      ).items.filter((item) => item.offer.service_request_id === requestId);
      expect(offers).toHaveLength(1);
      expect(
        offers[0]!.recipients.map((r) => r.technician_profile_id).sort(),
      ).toEqual([alice.profileId, bruno.profileId].sort());
      await http()
        .get(`/v1/organizations/${teamOrgId}/team-offers`)
        .set(alice.auth)
        .expect(403);

      // Le propriétaire choisit Alice
      await http()
        .post(`/v1/offers/${aliceOfferId}/accept`)
        .set(owner.auth)
        .expect(200);
      const detail = (
        await http()
          .get(`/v1/service-requests/${requestId}`)
          .set(client.auth)
          .expect(200)
      ).body as { status: string; assignment: { id: string } };
      assignmentId = detail.assignment.id;
      const assignment = (
        await http()
          .get(`/v1/assignments/${assignmentId}`)
          .set(alice.auth)
          .expect(200)
      ).body as Assignment;
      expect(assignment.technician_user_id).toBe(alice.id);
      expect(assignment.allowed_actions).toContain('start_travel');
      expect(
        await notifications(alice.auth, 'assignment.assigned_by_team'),
      ).toHaveLength(1);
      // Bruno ne voit pas la mission de sa collègue
      await http()
        .get(`/v1/assignments/${assignmentId}`)
        .set(bruno.auth)
        .expect(404);
      // Le propriétaire la voit, sans pouvoir agir à la place d'Alice
      const asOwner = (
        await http()
          .get(`/v1/assignments/${assignmentId}`)
          .set(owner.auth)
          .expect(200)
      ).body as Assignment;
      expect(asOwner.allowed_actions).toEqual([]);
      await http()
        .post(`/v1/assignments/${assignmentId}/start-travel`)
        .set(owner.auth)
        .expect((res) => expect([403, 404, 409]).toContain(res.status));
    });

    it('réaffectation avant le départ : Bruno reprend, Alice perd l’adresse ; après le départ, refusée', async () => {
      const assignments = (
        (
          await http()
            .get(`/v1/organizations/${teamOrgId}/team-assignments`)
            .set(owner.auth)
            .expect(200)
        ).body as { items: TeamAssignment[] }
      ).items;
      const row = assignments.find((item) => item.id === assignmentId)!;
      expect(row.technician.technician_profile_id).toBe(alice.profileId);
      expect(
        row.reassign_candidates.map((c) => c.technician_profile_id),
      ).toEqual([bruno.profileId]);
      // Un membre ne réaffecte pas
      await http()
        .post(`/v1/assignments/${assignmentId}/reassign`)
        .set(alice.auth)
        .send({ technician_profile_id: bruno.profileId })
        .expect(403);
      // Un technicien d'une autre organisation n'est pas une cible
      await http()
        .post(`/v1/assignments/${assignmentId}/reassign`)
        .set(owner.auth)
        .send({ technician_profile_id: randomUUID() })
        .expect(404);

      const moved = (
        await http()
          .post(`/v1/assignments/${assignmentId}/reassign`)
          .set(owner.auth)
          .send({ technician_profile_id: bruno.profileId })
          .expect(200)
      ).body as Assignment;
      expect(moved.technician_user_id).toBe(bruno.id);
      await http()
        .get(`/v1/assignments/${assignmentId}`)
        .set(alice.auth)
        .expect(404);
      const aliceOffer = (
        await http()
          .get(`/v1/offers/${aliceOfferId}`)
          .set(alice.auth)
          .expect(200)
      ).body as Offer;
      expect(aliceOffer.status).not.toBe('ACCEPTED');
      expect(aliceOffer.place.address_line1).toBeNull();
      const brunoOffer = (
        await http()
          .get(`/v1/offers/${brunoOfferId}`)
          .set(bruno.auth)
          .expect(200)
      ).body as Offer;
      expect(brunoOffer.status).toBe('ACCEPTED');
      expect(
        await notifications(client.auth, 'service_request.technician_changed'),
      ).toHaveLength(1);
      expect(
        await notifications(alice.auth, 'assignment.reassigned_away'),
      ).toHaveLength(1);

      // Une position déjà envoyée par Bruno (avant son départ) lui appartient : plus de réaffectation
      await http()
        .post(`/v1/assignments/${assignmentId}/positions`)
        .set(bruno.auth)
        .send({ latitude: 48.85, longitude: 2.35, accuracy_m: 20 })
        .expect(200);
      expect(
        code(
          await http()
            .post(`/v1/assignments/${assignmentId}/reassign`)
            .set(owner.auth)
            .send({ technician_profile_id: alice.profileId })
            .expect(409),
        ),
      ).toBe('assignment_not_reassignable');

      // Bruno part : plus de réaffectation, et son retrait de l'équipe est refusé
      await http()
        .post(`/v1/assignments/${assignmentId}/start-travel`)
        .set(bruno.auth)
        .expect(200);
      expect(
        code(
          await http()
            .post(`/v1/assignments/${assignmentId}/reassign`)
            .set(owner.auth)
            .send({ technician_profile_id: alice.profileId })
            .expect(409),
        ),
      ).toBe('assignment_not_reassignable');
      expect(
        code(
          await http()
            .post(
              `/v1/organizations/${teamOrgId}/technicians/${bruno.profileId}/remove`,
            )
            .set(owner.auth)
            .expect(409),
        ),
      ).toBe('technician_has_active_mission');
    });

    it('suspension de la société : toute l’équipe suit ; retrait d’un technicien : comptes et sessions fermés', async () => {
      await http()
        .post(`/v1/admin/technician-profiles/${ownerProfileId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Assurance à vérifier' })
        .expect((res) => {
          if (res.status !== 200) throw new Error(JSON.stringify(res.body));
        });
      expect(
        (
          (
            await http()
              .get('/v1/me/technician-profile')
              .set(alice.auth)
              .expect(200)
          ).body as { verification_status: string }
        ).verification_status,
      ).toBe('SUSPENDED');
      await http()
        .post(`/v1/admin/technician-profiles/${ownerProfileId}/reinstate`)
        .set(admin.auth)
        .send({ reason: 'Assurance vérifiée' })
        .expect(200);
      expect(
        (await team()).find((t) => t.technician_profile_id === alice.profileId),
      ).toMatchObject({ verification_status: 'ACCEPTED' });

      await http()
        .post(
          `/v1/organizations/${teamOrgId}/technicians/${alice.profileId}/remove`,
        )
        .set(owner.auth)
        .expect(204);
      await http().get('/v1/me').set(alice.auth).expect(401);
      expect((await team()).map((t) => t.technician_profile_id)).not.toContain(
        alice.profileId,
      );
      await http()
        .post(
          `/v1/organizations/${teamOrgId}/technicians/${alice.profileId}/remove`,
        )
        .set(owner.auth)
        .expect(404);
    });
  },
);
