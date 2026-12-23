import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { FileScanFeature } from '../src/modules/files/file-scan-config.js';
import { FileScanService } from '../src/modules/files/file-scan.service.js';
import {
  FileScanner,
  type ScanVerdict,
} from '../src/modules/files/file-scanner.js';
import { InfectedFileAlerts } from '../src/modules/notifications/infected-file-alerts.service.js';
import { enrollMfa } from './mfa-helper.js';
import { PNG } from './photo-helper.js';

type Account = { id: string; auth: { Authorization: string } };

const code = (res: request.Response) => (res.body as { code: string }).code;
const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');

/** Faux moteur : sain par défaut (la base de test contient les fichiers d'autres tests). */
class FakeScanner extends FileScanner {
  readonly infectedKeys = new Set<string>();
  down = false;
  scan(key: string): Promise<ScanVerdict> {
    if (this.down) return Promise.reject(new Error('service arrêté'));
    return Promise.resolve(
      this.infectedKeys.has(key)
        ? { status: 'INFECTED', signature: 'Eicar-Test-Signature' }
        : { status: 'CLEAN' },
    );
  }
}

function randomSiret(): string {
  const digits = [
    1 + randomInt(9),
    ...Array.from({ length: 12 }, () => randomInt(10)),
  ];
  const sum = digits.reduce((total, digit, index) => {
    const value = index % 2 === 0 ? digit * 2 : digit;
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return [...digits, (10 - (sum % 10)) % 10].join('');
}

/** Analyse antivirus (ADR 0028) : un PDF est caché aux autres jusqu'au verdict. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Antivirus (e2e)', () => {
  let app: INestApplication<App>;
  let owner: pg.Client;
  let legalIds: string[];
  let tech: Account;
  let admin: Account;
  const scanner = new FakeScanner();

  const http = () => request(app.getHttpServer());
  const scan = () =>
    app
      .get(FileScanService)
      .run((file) => app.get(InfectedFileAlerts).send(file));

  async function register(): Promise<Account> {
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `scan.${randomUUID()}@example.com`,
        password: 'Mot de passe très solide 1!',
        first_name: 'Jean',
        last_name: 'Dupont',
        accepted_legal_document_ids: legalIds,
      })
      .expect(201);
    const body = res.body as { access_token: string; user: { id: string } };
    return {
      id: body.user.id,
      auth: { Authorization: `Bearer ${body.access_token}` },
    };
  }

  /** Justificatif déposé par le technicien, avec la fiche du fichier. */
  async function upload(content: Buffer, filename: string) {
    const res = await http()
      .post('/v1/me/technician-profile/documents')
      .set(tech.auth)
      .field('document_type', 'IDENTITY')
      .field('expires_on', `${new Date().getUTCFullYear() + 1}-12-31`)
      .attach('file', content, { filename })
      .expect(201);
    const { id } = res.body as { id: string };
    const { rows } = await owner.query<{
      id: string;
      storage_key: string;
      scan_status: string;
    }>(
      `SELECT f.id, f.storage_key, f.scan_status FROM app.files f
         JOIN app.technician_documents d ON d.file_id = f.id WHERE d.id = $1`,
      [id],
    );
    return { id, file: rows[0]! };
  }

  const asTech = (id: string) =>
    http()
      .get(`/v1/me/technician-profile/documents/${id}/download`)
      .set(tech.auth);
  const asAdmin = (id: string) =>
    http().get(`/v1/admin/technician-documents/${id}/download`).set(admin.auth);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(FileScanFeature)
      .useValue(new FileScanFeature('https://file-scanner.example.test'))
      .overrideProvider(FileScanner)
      .useValue(scanner)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
    url.searchParams.delete('schema');
    owner = new pg.Client({ connectionString: url.toString() });
    await owner.connect();
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((document) => document.id);
    tech = await register();
    admin = await register();
    await enrollMfa(http, admin.auth);
    const prisma = app.get(PrismaService);
    const role = await prisma.client.role.findUniqueOrThrow({
      where: { code: 'SUPER_ADMIN' },
    });
    await prisma.client.userRole.create({
      data: { userId: admin.id, roleId: role.id },
    });
    await http()
      .post('/v1/me/technician-profile')
      .set(tech.auth)
      .send({
        legal_name: 'Jean Dupont Froid',
        address_line1: '4 rue des Artisans',
        postal_code: '69007',
        city: 'Lyon',
        siret: randomSiret(),
      })
      .expect(201);
  });

  afterAll(async () => {
    await owner?.end();
    await app?.close();
  });

  it('cache un PDF à l’administration jusqu’à son analyse, pas à son déposant', async () => {
    const { id } = await upload(PDF, 'identite.pdf');
    await asTech(id).expect(200);
    expect(code(await asAdmin(id).expect(409))).toBe('file_scan_pending');
    await scan();
    await asAdmin(id).expect(200);
    await asTech(id).expect(200);
  });

  it('ne fait pas attendre une photo, déjà réécrite au dépôt', async () => {
    const { id, file } = await upload(PNG, 'identite.png');
    expect(file.scan_status).toBe('CLEAN');
    await asAdmin(id).expect(200);
  });

  it('bloque un fichier infecté pour tous, prévient le déposant et laisse une trace', async () => {
    const { id, file } = await upload(PDF, 'piege.pdf');
    scanner.infectedKeys.add(file.storage_key);
    const report = await scan();
    expect(report.infected.map((found) => found.fileId)).toContain(file.id);
    expect(code(await asTech(id).expect(410))).toBe('file_infected');
    expect(code(await asAdmin(id).expect(410))).toBe('file_infected');

    const notifications = await http()
      .get('/v1/me/notifications')
      .set(tech.auth)
      .expect(200);
    expect(
      (notifications.body as { items: { type: string; body: string }[] }).items,
    ).toEqual([
      expect.objectContaining({
        type: 'file.infected',
        body: expect.stringContaining('piege.pdf') as string,
      }),
    ]);
    const { rows } = await owner.query(
      `SELECT after FROM app.audit_logs WHERE action = 'file.infected' AND resource_id = $1`,
      [file.id],
    );
    expect(rows).toEqual([{ after: { signature: 'Eicar-Test-Signature' } }]);

    // Verdict définitif : une nouvelle exécution ne change rien et ne prévient pas deux fois
    scanner.infectedKeys.clear();
    await scan();
    await asAdmin(id).expect(410);
  });

  it('garde le fichier caché quand le service est en panne, puis reprend', async () => {
    const { id } = await upload(PDF, 'attente.pdf');
    scanner.down = true;
    const report = await scan();
    expect(report).toMatchObject({ clean: 0, infected: [] });
    expect(report.failed).toBeGreaterThan(0);
    await asAdmin(id).expect(409);
    scanner.down = false;
    await scan();
    await asAdmin(id).expect(200);
  });

  it('interdit à l’API de changer elle-même un verdict', async () => {
    await expect(
      app.get(PrismaService).client.file.updateMany({
        where: { scanStatus: 'INFECTED' },
        data: { scanStatus: 'CLEAN' },
      }),
    ).rejects.toThrow();
  });
});
