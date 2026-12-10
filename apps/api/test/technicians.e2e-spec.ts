import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { enrollMfa } from './mfa-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; email: string; auth: Auth };
type Profile = {
  id: string;
  verification_status: string;
  decision_reason: string | null;
  organization: { id: string; technician_structure: string; siret: string };
  documents: {
    id: string;
    document_type: string;
    status: string;
    allowed_actions: string[];
  }[];
  missing_requirements: { field: string }[];
  allowed_actions: string[];
  verifications?: {
    from_status: string;
    to_status: string;
    reason: string | null;
  }[];
};

const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');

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

/** Techniciens indépendants (F10) : inscription, justificatifs, validation. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Techniciens (e2e)', () => {
  let app: INestApplication<App>;
  let runtime: pg.Client;
  let legalIds: string[];
  let tech: Account;
  let other: Account;
  let admin: Account;
  let profile: Profile;
  let siret: string;
  let insuranceId: string;

  const http = () => request(app.getHttpServer());
  const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;

  async function register(): Promise<Account> {
    const email = `technicians.${randomUUID()}@example.com`;
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email,
        password: 'Mot de passe très solide 1!',
        first_name: 'Jean',
        last_name: 'Dupont',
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

  const upload = (account: Account, type: string, expiresOn?: string) => {
    const req = http()
      .post('/v1/me/technician-profile/documents')
      .set(account.auth)
      .field('document_type', type);
    if (expiresOn) req.field('expires_on', expiresOn);
    return req.attach('file', PDF, {
      filename: `${type.toLowerCase()}.pdf`,
      contentType: 'application/pdf',
    });
  };

  async function own(): Promise<Profile> {
    return (
      await http().get('/v1/me/technician-profile').set(tech.auth).expect(200)
    ).body as Profile;
  }

  async function decide(action: string, body: object = {}, status = 200) {
    const res = await http()
      .post(`/v1/admin/technician-profiles/${profile.id}/${action}`)
      .set(admin.auth)
      .send(body)
      .expect(status);
    return res.body as Profile & { code?: string };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const url = new URL(process.env.DATABASE_URL ?? '');
    url.searchParams.delete('schema');
    runtime = new pg.Client({ connectionString: url.toString() });
    await runtime.connect();
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((document) => document.id);
    tech = await register();
    other = await register();
    admin = await register();
    await enrollMfa(http, admin.auth);
    const prisma = app.get(PrismaService);
    const superAdmin = await prisma.client.role.findUniqueOrThrow({
      where: { code: 'SUPER_ADMIN' },
    });
    await prisma.client.userRole.create({
      data: { userId: admin.id, roleId: superAdmin.id },
    });
    siret = randomSiret();
  });

  afterAll(async () => {
    await runtime.end();
    await app.close();
  });

  it('s’inscrit comme indépendant : SIRET contrôlé, organisation d’un seul membre, dossier en brouillon', async () => {
    await http().get('/v1/me/technician-profile').set(tech.auth).expect(404);
    const base = {
      legal_name: 'Jean Dupont Froid',
      address_line1: '4 rue des Artisans',
      postal_code: '69007',
      city: 'Lyon',
      bio: 'Frigoriste depuis 12 ans',
    };
    const invalid = await http()
      .post('/v1/me/technician-profile')
      .set(tech.auth)
      .send({ ...base, siret: '12345678901234' })
      .expect(422);
    expect((invalid.body as { code: string }).code).toBe('invalid_siret');
    await http()
      .post('/v1/me/technician-profile')
      .set(tech.auth)
      .send(base)
      .expect(422);

    const res = await http()
      .post('/v1/me/technician-profile')
      .set(tech.auth)
      .send({ ...base, siret })
      .expect(201);
    profile = res.body as Profile;
    expect(profile).toMatchObject({
      verification_status: 'DRAFT',
      organization: { technician_structure: 'INDEPENDENT', siret },
      allowed_actions: ['update', 'upload_document'],
    });
    expect(profile.missing_requirements.map((item) => item.field)).toEqual(
      expect.arrayContaining([
        'documents.REGISTRATION',
        'documents.IDENTITY',
        'documents.INSURANCE',
      ]),
    );

    await http()
      .post('/v1/me/technician-profile')
      .set(tech.auth)
      .send({ ...base, siret: randomSiret() })
      .expect(409);
    const taken = await http()
      .post('/v1/me/technician-profile')
      .set(other.auth)
      .send({ ...base, siret })
      .expect(409);
    expect((taken.body as { code: string }).code).toBe('siret_taken');
  });

  it('garde l’organisation d’un indépendant cohérente : propriétaire unique, identité modifiée par le dossier', async () => {
    const mine = await http()
      .get('/v1/me/organizations')
      .set(tech.auth)
      .expect(200);
    expect(
      (mine.body as { items: { id: string; role: string }[] }).items,
    ).toEqual([
      expect.objectContaining({
        id: profile.organization.id,
        role: 'TECHNICIAN_OWNER',
      }),
    ]);
    const invite = await http()
      .post(`/v1/organizations/${profile.organization.id}/invitations`)
      .set(tech.auth)
      .send({ email: other.email, role: 'TECHNICIAN_MEMBER' })
      .expect(409);
    expect((invite.body as { code: string }).code).toBe(
      'independent_technician_single_member',
    );
    const locked = await http()
      .patch(`/v1/organizations/${profile.organization.id}`)
      .set(tech.auth)
      .send({ siret: randomSiret() })
      .expect(409);
    expect((locked.body as { code: string }).code).toBe(
      'technician_identity_locked',
    );
    await http()
      .patch(`/v1/organizations/${profile.organization.id}`)
      .set(tech.auth)
      .send({ trade_name: 'Dupont Froid' })
      .expect(200);
  });

  it('dépose ses justificatifs (type, expiration contrôlés) puis soumet un dossier complet', async () => {
    const incomplete = await http()
      .post('/v1/me/technician-profile/submit')
      .set(tech.auth)
      .expect(422);
    expect(incomplete.body).toMatchObject({ code: 'incomplete_profile' });
    const code = (res: request.Response) => (res.body as { code: string }).code;
    expect(code(await upload(tech, 'INSURANCE').expect(422))).toBe(
      'expiry_date_required',
    );
    expect(
      code(await upload(tech, 'INSURANCE', '2020-01-01').expect(422)),
    ).toBe('document_expired');
    expect(code(await upload(tech, 'INCONNU').expect(422))).toBe(
      'unknown_document_type',
    );
    await upload(tech, 'REGISTRATION').expect(201);
    await upload(
      tech,
      'IDENTITY',
      `${new Date().getUTCFullYear() + 5}-01-01`,
    ).expect(201);
    insuranceId = (
      (await upload(tech, 'INSURANCE', nextYear).expect(201)).body as {
        id: string;
      }
    ).id;

    await http()
      .patch('/v1/me/technician-profile')
      .set(tech.auth)
      .send({ phone: '+33 6 12 34 56 78', siret: '11111111111111' })
      .expect(422);
    const updated = await http()
      .patch('/v1/me/technician-profile')
      .set(tech.auth)
      .send({ phone: '+33 6 12 34 56 78' })
      .expect(200);
    expect((updated.body as Profile).allowed_actions).toContain('submit');
    expect((updated.body as Profile).missing_requirements).toEqual([]);

    const submitted = await http()
      .post('/v1/me/technician-profile/submit')
      .set(tech.auth)
      .expect(200);
    expect((submitted.body as Profile).verification_status).toBe('SUBMITTED');
    expect(
      code(
        await http()
          .patch('/v1/me/technician-profile')
          .set(tech.auth)
          .send({ bio: 'x' })
          .expect(409),
      ),
    ).toBe('technician_profile_locked');
    await upload(tech, 'OTHER').expect(409);
  });

  it('l’administration instruit : vérification, complément, justificatif refusé, nouvelle soumission, acceptation', async () => {
    await http()
      .get('/v1/admin/technician-profiles')
      .set(tech.auth)
      .expect(403);
    const list = await http()
      .get('/v1/admin/technician-profiles')
      .query({ status: 'SUBMITTED', q: siret })
      .set(admin.auth)
      .expect(200);
    expect(
      (list.body as { items: { id: string }[] }).items.map((item) => item.id),
    ).toEqual([profile.id]);
    const link = await http()
      .get(`/v1/admin/technician-documents/${insuranceId}/download`)
      .set(admin.auth)
      .expect(200);
    expect(
      (link.body as { url: string }).url.startsWith(
        `memory://files/org/${profile.organization.id}/`,
      ),
    ).toBe(true);

    expect((await decide('accept', {}, 409)).code).toBe('invalid_transition');
    await decide('start-review');
    await decide('request-changes', {}, 422);
    const changes = await decide('request-changes', {
      reason: 'Attestation d’assurance illisible',
    });
    expect(changes.verification_status).toBe('CHANGES_REQUESTED');
    await http()
      .post(`/v1/admin/technician-documents/${insuranceId}/reject`)
      .set(admin.auth)
      .send({ reason: 'Illisible' })
      .expect(200);

    const seen = await own();
    expect(seen).toMatchObject({
      verification_status: 'CHANGES_REQUESTED',
      decision_reason: 'Attestation d’assurance illisible',
    });
    expect(seen.missing_requirements.map((item) => item.field)).toEqual([
      'documents.INSURANCE',
    ]);
    await upload(tech, 'INSURANCE', nextYear).expect(201);
    await http()
      .post('/v1/me/technician-profile/submit')
      .set(tech.auth)
      .expect(200);

    await decide('start-review');
    const accepted = await decide('accept', { reason: 'Dossier conforme' });
    expect(accepted.verification_status).toBe('ACCEPTED');
    expect(
      accepted.documents
        .filter(
          (document) =>
            document.document_type !== 'INSURANCE' ||
            document.status !== 'REJECTED',
        )
        .every((document) => document.status === 'ACCEPTED'),
    ).toBe(true);
    expect(accepted.verifications?.map((item) => item.to_status)).toEqual([
      'SUBMITTED',
      'IN_REVIEW',
      'CHANGES_REQUESTED',
      'SUBMITTED',
      'IN_REVIEW',
      'ACCEPTED',
    ]);
    const audit = await http()
      .get('/v1/admin/audit-logs')
      .query({ resource_type: 'technician_profile', resource_id: profile.id })
      .set(admin.auth)
      .expect(200);
    expect(
      (audit.body as { items: { action: string }[] }).items.map(
        (item) => item.action,
      ),
    ).toEqual(
      expect.arrayContaining([
        'technician.accepted',
        'technician.changes_requested',
        'technician.review_started',
      ]),
    );
  });

  it('un technicien accepté renouvelle ses justificatifs ; suspension et réintégration motivées', async () => {
    const accepted = await own();
    const registration = accepted.documents.find(
      (document) => document.document_type === 'REGISTRATION',
    )!;
    expect(registration.allowed_actions).toEqual(['download']);
    await http()
      .post(`/v1/me/technician-profile/documents/${registration.id}/archive`)
      .set(tech.auth)
      .expect(409);
    const renewal = await upload(
      tech,
      'INSURANCE',
      `${new Date().getUTCFullYear() + 2}-06-30`,
    ).expect(201);
    expect((renewal.body as { status: string }).status).toBe('PENDING');

    await decide('refuse', { reason: 'x'.repeat(5) }, 409);
    await decide('suspend', {}, 422);
    expect(
      (await decide('suspend', { reason: 'Assurance à vérifier' }))
        .verification_status,
    ).toBe('SUSPENDED');
    expect(
      (await decide('reinstate', { reason: 'Assurance vérifiée' }))
        .verification_status,
    ).toBe('ACCEPTED');
  });

  it('R20 : prévient avant l’expiration, laisse 7 jours, puis bloque jusqu’au dépôt d’un justificatif valable', async () => {
    const compliance = async () =>
      (await own()) as Profile & {
        compliance: {
          status: string;
          can_operate: boolean;
          document_types: string[];
        };
      };
    expect((await compliance()).compliance).toMatchObject({
      status: 'OK',
      can_operate: true,
    });
    const owners = new pg.Client({
      connectionString: process.env.E2E_OWNER_DATABASE_URL?.replace(
        '?schema=app',
        '',
      ),
    });
    await owners.connect();
    const setInsuranceExpiry = (offsetDays: number) =>
      owners.query(
        `UPDATE app.technician_documents d SET expires_on = (current_date + $2::int)
         FROM app.technician_document_types t
         WHERE d.document_type_id = t.id AND t.code = 'INSURANCE' AND d.technician_profile_id = $1`,
        [profile.id, offsetDays],
      );
    try {
      await setInsuranceExpiry(10);
      expect((await compliance()).compliance).toMatchObject({
        status: 'EXPIRING_SOON',
        can_operate: true,
      });
      await setInsuranceExpiry(-3);
      expect((await compliance()).compliance).toMatchObject({
        status: 'GRACE_PERIOD',
        can_operate: true,
      });
      await setInsuranceExpiry(-10);
      const blocked = await compliance();
      expect(blocked.compliance).toMatchObject({
        status: 'BLOCKED',
        can_operate: false,
        document_types: ['INSURANCE'],
      });
      expect(blocked.verification_status).toBe('ACCEPTED');
      const list = await http()
        .get('/v1/admin/technician-profiles')
        .query({ q: siret })
        .set(admin.auth)
        .expect(200);
      expect(
        (list.body as { items: { compliance_status: string }[] }).items[0]
          .compliance_status,
      ).toBe('BLOCKED');
      // Dépôt d'une attestation valable : déblocage immédiat
      await upload(tech, 'INSURANCE', nextYear).expect(201);
      expect((await compliance()).compliance).toMatchObject({
        status: 'OK',
        can_operate: true,
      });
    } finally {
      await owners.end();
    }
  });

  it('les types de justificatifs se configurent ; un nouveau type exigé apparaît dans ce qui manque', async () => {
    const code = `TEST_${randomUUID().slice(0, 8).toUpperCase().replace(/-/g, '')}`;
    const created = await http()
      .post('/v1/admin/technician-document-types')
      .set(admin.auth)
      .send({ code, label: 'Justificatif de test' })
      .expect(201);
    const typeId = (created.body as { id: string }).id;
    await http()
      .post('/v1/admin/technician-document-types')
      .set(admin.auth)
      .send({ code, label: 'Doublon' })
      .expect(409);
    await http()
      .patch(`/v1/admin/technician-document-types/${typeId}`)
      .set(admin.auth)
      .send({ is_required: true })
      .expect(200);
    try {
      expect(
        (await own()).missing_requirements.map((item) => item.field),
      ).toContain(`documents.${code}`);
      const types = await http()
        .get('/v1/technician-document-types')
        .set(tech.auth)
        .expect(200);
      expect(
        (types.body as { code: string }[]).map((type) => type.code),
      ).toContain(code);
    } finally {
      await http()
        .patch(`/v1/admin/technician-document-types/${typeId}`)
        .set(admin.auth)
        .send({ is_active: false })
        .expect(200);
    }
  });

  it('isole les dossiers : invisibles pour un autre compte, lisibles par l’administration', async () => {
    await http()
      .get(`/v1/me/technician-profile/documents/${insuranceId}/download`)
      .set(other.auth)
      .expect(404);
    await http()
      .get(`/v1/admin/technician-profiles/${profile.id}`)
      .set(other.auth)
      .expect(403);
    const count = async (userId: string, table: string) => {
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          userId,
        ]);
        const rows = await runtime.query<{ count: string }>(
          `SELECT count(*) FROM app.${table} WHERE organization_id = $1`,
          [profile.organization.id],
        );
        return Number(rows.rows[0].count);
      } finally {
        await runtime.query('ROLLBACK');
      }
    };
    expect(await count(other.id, 'technician_profiles')).toBe(0);
    expect(await count(other.id, 'technician_documents')).toBe(0);
    expect(await count(other.id, 'files')).toBe(0);
    expect(await count(admin.id, 'technician_profiles')).toBe(1);
    expect(await count(admin.id, 'files')).toBeGreaterThan(0);
  });
});
