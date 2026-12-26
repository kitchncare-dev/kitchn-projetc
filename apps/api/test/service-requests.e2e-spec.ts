import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PNG } from './photo-helper.js';
import { verifyEmail } from './verify-email-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; email: string; auth: Auth };
type ServiceRequest = {
  id: string;
  organization_id: string;
  establishment: { id: string; name: string };
  equipment: { id: string; display_name: string; thermal_class: string };
  urgency: string;
  scheduled_for: string | null;
  description: string;
  status: string;
  created_by: { id: string };
  submitted_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  cancelled_by: { id: string } | null;
  allowed_actions: string[];
  attachments: { id: string; mime_type: string; original_name: string }[];
  equipment_snapshot: Record<string, unknown> | null;
  establishment_snapshot: Record<string, unknown> | null;
};
type Page = { items: ServiceRequest[]; total: number };
type HistoryEntry = {
  from_status: string | null;
  to_status: string;
  actor_user_id: string | null;
  reason: string | null;
};

const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString();
const code = (res: request.Response) => (res.body as { code: string }).code;

/** Demandes d'intervention (F13 A) : brouillon, pièces jointes, envoi, annulation, isolation. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Demandes d’intervention (e2e)',
  () => {
    let app: INestApplication<App>;
    let runtime: pg.Client;
    let legalIds: string[];
    let owner: Account;
    let employee: Account;
    let outsider: Account;
    let orgId: string;
    let parisId: string;
    let lyonId: string;
    let ovenId: string;
    let fridgeId: string;
    let archivedId: string;
    let outsiderEquipmentId: string;
    let draftId: string;
    let lyonRequestId: string;

    const http = () => request(app.getHttpServer());

    async function register(prefix: string): Promise<Account> {
      const email = `${prefix}.${randomUUID()}@example.com`;
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email,
          password: 'Mot de passe très solide 1!',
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

    async function organization(account: Account, name: string) {
      const res = await http()
        .post('/v1/organizations')
        .set(account.auth)
        .send({ type: 'CUSTOMER', legal_name: name })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    async function establishment(
      account: Account,
      organizationId: string,
      city: string,
    ) {
      const res = await http()
        .post(`/v1/organizations/${organizationId}/establishments`)
        .set(account.auth)
        .send({
          name: `Site de ${city}`,
          address_line1: '3 rue des Halles',
          postal_code: '75001',
          city,
          access_instructions: 'Entrée de service, sonner deux fois',
        })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    async function equipment(
      account: Account,
      establishmentId: string,
      typeName: string,
      thermalClass: 'HOT' | 'COLD',
    ) {
      const library = await http()
        .post(`/v1/establishments/${establishmentId}/libraries`)
        .set(account.auth)
        .send({ name: `Cuisine ${randomUUID().slice(0, 8)}` })
        .expect(201);
      const res = await http()
        .post(`/v1/libraries/${(library.body as { id: string }).id}/equipment`)
        .set(account.auth)
        .send({
          custom_type_name: typeName,
          thermal_class: thermalClass,
          model: 'XR-200',
        })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    const create = (
      account: Account,
      establishmentId: string,
      body: Record<string, unknown>,
    ) =>
      http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(account.auth)
        .send(body);

    const detail = async (account: Account, id: string) =>
      (
        await http()
          .get(`/v1/service-requests/${id}`)
          .set(account.auth)
          .expect(200)
      ).body as ServiceRequest;

    const list = async (account: Account, query: Record<string, string> = {}) =>
      (
        await http()
          .get(`/v1/organizations/${orgId}/service-requests`)
          .query(query)
          .set(account.auth)
          .expect(200)
      ).body as Page;

    const history = async (account: Account, id: string) =>
      (
        await http()
          .get(`/v1/service-requests/${id}/status-history`)
          .set(account.auth)
          .expect(200)
      ).body as HistoryEntry[];

    const notificationTypes = async (account: Account) =>
      (
        (await http().get('/v1/me/notifications').set(account.auth).expect(200))
          .body as { items: { type: string; link: string | null }[] }
      ).items;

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
      legalIds = (legal.body as { id: string }[]).map(
        (document) => document.id,
      );

      owner = await register('requests.owner');
      employee = await register('requests.employee');
      outsider = await register('requests.outsider');
      orgId = await organization(owner, 'Brasserie des demandes');
      parisId = await establishment(owner, orgId, 'Paris');
      lyonId = await establishment(owner, orgId, 'Lyon');
      ovenId = await equipment(owner, parisId, 'Four mixte', 'HOT');
      fridgeId = await equipment(owner, lyonId, 'Chambre froide', 'COLD');
      archivedId = await equipment(owner, parisId, 'Friteuse', 'HOT');
      await http()
        .post(`/v1/equipment/${archivedId}/archive`)
        .set(owner.auth)
        .expect(200);

      // Employé : accès au seul site de Lyon
      const invitation = await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(owner.auth)
        .send({ email: employee.email, role: 'CUSTOMER_EMPLOYEE' })
        .expect(201);
      await verifyEmail(app, employee.email);
      await http()
        .post(
          `/v1/invitations/${(invitation.body as { id: string }).id}/accept`,
        )
        .set(employee.auth)
        .expect(200);
      await http()
        .put(`/v1/establishments/${lyonId}/members`)
        .set(owner.auth)
        .send({ user_ids: [employee.id] })
        .expect(200);

      const outsiderOrg = await organization(outsider, 'Autre restaurant');
      const outsiderSite = await establishment(outsider, outsiderOrg, 'Lille');
      outsiderEquipmentId = await equipment(
        outsider,
        outsiderSite,
        'Lave-vaisselle',
        'HOT',
      );
    });

    afterAll(async () => {
      await runtime.end();
      await app.close();
    });

    it('crée un brouillon sur un équipement de l’établissement', async () => {
      const res = await create(owner, parisId, {
        equipment_id: ovenId,
        urgency: 'NORMAL',
        description: '  Le four ne chauffe plus au-delà de 120 °C.  ',
      }).expect(201);
      const created = res.body as ServiceRequest;
      draftId = created.id;
      expect(created).toMatchObject({
        organization_id: orgId,
        establishment: { id: parisId, name: 'Site de Paris' },
        equipment: {
          id: ovenId,
          display_name: 'Four mixte',
          thermal_class: 'HOT',
        },
        urgency: 'NORMAL',
        scheduled_for: null,
        description: 'Le four ne chauffe plus au-delà de 120 °C.',
        status: 'DRAFT',
        created_by: { id: owner.id },
        submitted_at: null,
        attachments: [],
        equipment_snapshot: null,
        establishment_snapshot: null,
      });
      expect(created.allowed_actions).toEqual([
        'update',
        'add_attachment',
        'submit',
        'cancel',
        'delete',
      ]);
      expect(await history(owner, draftId)).toEqual([
        expect.objectContaining({
          from_status: null,
          to_status: 'DRAFT',
          actor_user_id: owner.id,
        }),
      ]);
    });

    it('valide l’urgence, la date planifiée, la description et l’équipement', async () => {
      const base = {
        equipment_id: ovenId,
        urgency: 'NORMAL',
        description: 'Panne',
      };
      expect(
        code(
          await create(owner, parisId, { ...base, description: '   ' }).expect(
            422,
          ),
        ),
      ).toBe('validation_error');
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            urgency: 'TRES_URGENT',
          }).expect(422),
        ),
      ).toBe('validation_error');
      expect(
        code(
          await create(owner, parisId, { ...base, price_cents: 0 }).expect(422),
        ),
      ).toBe('validation_error');
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            urgency: 'SCHEDULED',
          }).expect(422),
        ),
      ).toBe('scheduled_for_required');
      // Une date seule ne suffit pas : date ET heure précises
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            urgency: 'SCHEDULED',
            scheduled_for: '2030-01-15',
          }).expect(422),
        ),
      ).toBe('validation_error');
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            urgency: 'SCHEDULED',
            scheduled_for: inDays(-1),
          }).expect(422),
        ),
      ).toBe('scheduled_for_in_past');
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            scheduled_for: inDays(3),
          }).expect(422),
        ),
      ).toBe('scheduled_for_not_allowed');
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            equipment_id: fridgeId,
          }).expect(422),
        ),
      ).toBe('equipment_not_in_establishment');
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            equipment_id: archivedId,
          }).expect(409),
        ),
      ).toBe('equipment_archived');
      // Équipement d'une autre organisation : invisible
      expect(
        code(
          await create(owner, parisId, {
            ...base,
            equipment_id: outsiderEquipmentId,
          }).expect(404),
        ),
      ).toBe('equipment_not_found');
    });

    it('modifie un brouillon : planifiée avec date et heure, puis urgente (date effacée)', async () => {
      const when = inDays(5);
      const scheduled = await http()
        .patch(`/v1/service-requests/${draftId}`)
        .set(owner.auth)
        .send({ urgency: 'SCHEDULED', scheduled_for: when })
        .expect(200);
      expect(scheduled.body).toMatchObject({
        urgency: 'SCHEDULED',
        scheduled_for: when,
      });
      const urgent = await http()
        .patch(`/v1/service-requests/${draftId}`)
        .set(owner.auth)
        .send({ urgency: 'URGENT', description: 'Four en panne totale' })
        .expect(200);
      expect(urgent.body).toMatchObject({
        urgency: 'URGENT',
        scheduled_for: null,
        description: 'Four en panne totale',
      });
      expect(
        code(
          await http()
            .patch(`/v1/service-requests/${draftId}`)
            .set(owner.auth)
            .send({ equipment_id: fridgeId })
            .expect(422),
        ),
      ).toBe('equipment_not_in_establishment');
    });

    it('joint, lit et retire des photos sur un brouillon', async () => {
      const added = await http()
        .post(`/v1/service-requests/${draftId}/attachments`)
        .set(owner.auth)
        .attach('file', PNG, {
          filename: 'panne.png',
          contentType: 'application/octet-stream',
        })
        .expect(201);
      const attachment = added.body as { id: string; mime_type: string };
      expect(attachment.mime_type).toBe('image/png');
      const link = await http()
        .get(
          `/v1/service-requests/${draftId}/attachments/${attachment.id}/download`,
        )
        .set(owner.auth)
        .expect(200);
      expect((link.body as { url: string }).url).toBeTruthy();

      const second = await http()
        .post(`/v1/service-requests/${draftId}/attachments`)
        .set(owner.auth)
        .attach('file', PNG, { filename: 'plaque.png' })
        .expect(201);
      await http()
        .post(
          `/v1/service-requests/${draftId}/attachments/${(second.body as { id: string }).id}/remove`,
        )
        .set(owner.auth)
        .expect(204);
      expect(
        code(
          await http()
            .post(
              `/v1/service-requests/${draftId}/attachments/${(second.body as { id: string }).id}/remove`,
            )
            .set(owner.auth)
            .expect(404),
        ),
      ).toBe('attachment_not_found');
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${draftId}/attachments`)
            .set(owner.auth)
            .attach('file', Buffer.from('texte brut'), {
              filename: 'note.txt',
            })
            .expect(422),
        ),
      ).toBe('unsupported_file_type');
      expect((await detail(owner, draftId)).attachments).toEqual([
        expect.objectContaining({
          id: attachment.id,
          original_name: 'panne.png',
        }),
      ]);
    });

    it('envoie la demande : figée, copies de l’équipement et de l’établissement, notification', async () => {
      const res = await http()
        .post(`/v1/service-requests/${draftId}/submit`)
        .set(owner.auth)
        .expect(200);
      const submitted = res.body as ServiceRequest;
      // L'envoi lance la diffusion (F14, testée dans dispatch.e2e-spec) : sans technicien qui couvre l'adresse,
      // la demande passe aussitôt à NO_TECHNICIAN ; elle reste annulable dans les deux cas.
      // Demande urgente : la relance plus chère peut aussi être proposée (F14).
      expect(['SUBMITTED', 'NO_TECHNICIAN']).toContain(submitted.status);
      expect(submitted.submitted_at).not.toBeNull();
      expect(submitted.allowed_actions).toContain('cancel');
      expect(submitted.allowed_actions).not.toContain('submit');
      expect(submitted.equipment_snapshot).toMatchObject({
        id: ovenId,
        display_name: 'Four mixte',
        thermal_class: 'HOT',
        model: 'XR-200',
      });
      expect(submitted.equipment_snapshot).not.toHaveProperty(
        'allowed_actions',
      );
      expect(submitted.establishment_snapshot).toMatchObject({
        id: parisId,
        name: 'Site de Paris',
        address_line1: '3 rue des Halles',
        city: 'Paris',
        access_instructions: 'Entrée de service, sonner deux fois',
      });

      // La fiche de l'équipement change ensuite : la copie de la demande, non
      const oven = await http()
        .get(`/v1/equipment/${ovenId}`)
        .set(owner.auth)
        .expect(200);
      await http()
        .patch(`/v1/equipment/${ovenId}`)
        .set(owner.auth)
        .send({
          model: 'XR-300',
          version: (oven.body as { version: number }).version,
        })
        .expect(200);
      expect((await detail(owner, draftId)).equipment_snapshot).toMatchObject({
        model: 'XR-200',
      });

      expect(await notificationTypes(owner)).toContainEqual(
        expect.objectContaining({
          type: 'service_request.submitted',
          link: `/demandes/${draftId}`,
        }),
      );
      expect(
        (await history(owner, draftId)).map((e) => e.to_status).slice(0, 2),
      ).toEqual(['DRAFT', 'SUBMITTED']);
    });

    it('une demande envoyée ne se modifie plus, ne se complète plus et ne se renvoie pas', async () => {
      expect(
        code(
          await http()
            .patch(`/v1/service-requests/${draftId}`)
            .set(owner.auth)
            .send({ description: 'Autre chose' })
            .expect(409),
        ),
      ).toBe('request_not_editable');
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${draftId}/attachments`)
            .set(owner.auth)
            .attach('file', PNG, { filename: 'tard.png' })
            .expect(409),
        ),
      ).toBe('request_not_editable');
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${draftId}/submit`)
            .set(owner.auth)
            .expect(409),
        ),
      ).toBe('request_not_editable');
    });

    it('à l’envoi, l’équipement doit être encore utilisable', async () => {
      const spare = await equipment(owner, parisId, 'Salamandre', 'HOT');
      const draft = (
        await create(owner, parisId, {
          equipment_id: spare,
          urgency: 'NORMAL',
          description: 'Résistance HS',
        }).expect(201)
      ).body as ServiceRequest;
      await http()
        .post(`/v1/equipment/${spare}/archive`)
        .set(owner.auth)
        .expect(200);
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${draft.id}/submit`)
            .set(owner.auth)
            .expect(409),
        ),
      ).toBe('equipment_archived');
    });

    it('un membre limité à un établissement ne voit et ne crée que pour celui-ci', async () => {
      const res = await create(employee, lyonId, {
        equipment_id: fridgeId,
        urgency: 'SCHEDULED',
        scheduled_for: inDays(2),
        description: 'Contrôle du compresseur, bruit anormal',
      }).expect(201);
      lyonRequestId = (res.body as ServiceRequest).id;
      await http()
        .post(`/v1/service-requests/${lyonRequestId}/submit`)
        .set(employee.auth)
        .expect(200);

      expect(
        code(
          await create(employee, parisId, {
            equipment_id: ovenId,
            urgency: 'NORMAL',
            description: 'Panne',
          }).expect(404),
        ),
      ).toBe('establishment_not_found');
      expect(
        code(
          await http()
            .get(`/v1/service-requests/${draftId}`)
            .set(employee.auth)
            .expect(404),
        ),
      ).toBe('service_request_not_found');
      const visible = await list(employee);
      expect(visible.items.map((item) => item.id)).toEqual([lyonRequestId]);
      expect(visible.total).toBe(1);
    });

    it('filtre la liste (statut, urgence, établissement, équipement, dates)', async () => {
      const all = await list(owner);
      expect(all.total).toBeGreaterThanOrEqual(3);
      expect(
        (await list(owner, { establishment_id: lyonId })).items.map(
          (item) => item.id,
        ),
      ).toEqual([lyonRequestId]);
      expect(
        (await list(owner, { equipment_id: ovenId })).items.map(
          (item) => item.id,
        ),
      ).toEqual([draftId]);
      const lyonStatus = (await detail(owner, lyonRequestId)).status;
      expect(
        (
          await list(owner, { status: lyonStatus, urgency: 'SCHEDULED' })
        ).items.map((item) => item.id),
      ).toEqual([lyonRequestId]);
      expect(
        (await list(owner, { status: 'DRAFT', urgency: 'SCHEDULED' })).total,
      ).toBe(0);
      expect((await list(owner, { created_from: inDays(1) })).total).toBe(0);
      expect((await list(owner, { created_to: inDays(1) })).total).toBe(
        all.total,
      );
      await http()
        .get(`/v1/organizations/${orgId}/service-requests`)
        .query({ status: 'DONE' })
        .set(owner.auth)
        .expect(422);
    });

    it('annule une demande envoyée : motif, historique, créateur prévenu', async () => {
      const res = await http()
        .post(`/v1/service-requests/${lyonRequestId}/cancel`)
        .set(owner.auth)
        .send({ reason: 'Compresseur remplacé sous garantie' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'CANCELLED',
        cancel_reason: 'Compresseur remplacé sous garantie',
        cancelled_by: { id: owner.id },
        allowed_actions: [],
      });
      const entries = await history(employee, lyonRequestId);
      expect(entries.slice(0, 2)).toEqual([
        expect.objectContaining({ from_status: null, to_status: 'DRAFT' }),
        expect.objectContaining({
          from_status: 'DRAFT',
          to_status: 'SUBMITTED',
          actor_user_id: employee.id,
        }),
      ]);
      // Entre les deux, la diffusion a pu conclure à l'absence de technicien (F14)
      expect(entries.at(-1)).toEqual(
        expect.objectContaining({
          from_status: expect.stringMatching(/^(SUBMITTED|NO_TECHNICIAN)$/),
          to_status: 'CANCELLED',
          actor_user_id: owner.id,
          reason: 'Compresseur remplacé sous garantie',
        }),
      );
      expect(await notificationTypes(employee)).toContainEqual(
        expect.objectContaining({ type: 'service_request.cancelled' }),
      );
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${lyonRequestId}/cancel`)
            .set(owner.auth)
            .send({})
            .expect(409),
        ),
      ).toBe('request_not_cancellable');
    });

    it('une seule demande en cours par équipement ; l’annulation le libère', async () => {
      expect(
        code(
          await create(owner, parisId, {
            equipment_id: ovenId,
            urgency: 'NORMAL',
            description: 'Deuxième panne',
          }).expect(409),
        ),
      ).toBe('equipment_has_open_request');
      // La demande de Lyon a été annulée : la chambre froide est libre
      await create(employee, lyonId, {
        equipment_id: fridgeId,
        urgency: 'URGENT',
        description: 'Le compresseur ne démarre plus',
      }).expect(201);
    });

    it('isole les organisations, par l’API et en base (RLS)', async () => {
      for (const call of [
        http().get(`/v1/service-requests/${draftId}`),
        http().get(`/v1/service-requests/${draftId}/status-history`),
        http().patch(`/v1/service-requests/${draftId}`).send({}),
        http().post(`/v1/service-requests/${draftId}/cancel`).send({}),
        http().post(`/v1/service-requests/${draftId}/submit`),
      ]) {
        expect(code(await call.set(outsider.auth).expect(404))).toBe(
          'service_request_not_found',
        );
      }
      await http()
        .get(`/v1/organizations/${orgId}/service-requests`)
        .set(outsider.auth)
        .expect(404);
      await create(outsider, parisId, {
        equipment_id: ovenId,
        urgency: 'NORMAL',
        description: 'Intrusion',
      }).expect(404);

      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          outsider.id,
        ]);
        for (const table of [
          'service_requests',
          'service_request_attachments',
          'service_request_status_history',
        ]) {
          const rows = await runtime.query<{ count: string }>(
            `SELECT count(*) FROM app.${table} WHERE organization_id = $1`,
            [orgId],
          );
          expect(rows.rows[0].count).toBe('0');
        }
      } finally {
        await runtime.query('ROLLBACK');
      }
    });

    it('la base refuse une demande planifiée sans date et l’effacement de l’historique', async () => {
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          owner.id,
        ]);
        await expect(
          runtime.query(
            `UPDATE app.service_requests SET urgency = 'SCHEDULED' WHERE id = $1`,
            [draftId],
          ),
        ).rejects.toThrow(/service_requests_scheduled_for_iff_scheduled/);
      } finally {
        await runtime.query('ROLLBACK');
      }
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          owner.id,
        ]);
        await expect(
          runtime.query(
            'DELETE FROM app.service_request_status_history WHERE service_request_id = $1',
            [draftId],
          ),
        ).rejects.toThrow(/permission denied/);
      } finally {
        await runtime.query('ROLLBACK');
      }
    });
  },
);
