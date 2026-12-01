import pg from 'pg';
import {
  createPrismaClient,
  PrismaService,
} from '../src/core/database/prisma.service.js';
import { DatabaseHealthService } from '../src/health/database-health.service.js';

/**
 * Vérifie le résultat des migrations sur la base de test (DATABASE_URL), appliquées par test/global-setup.ts.
 * Sans DATABASE_URL, ces tests sont ignorés (voir CLAUDE.md : la CI fournit une base PostgreSQL de test).
 */
const url = process.env.DATABASE_URL;

describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Migrations et droits de la base (e2e)',
  () => {
    let client: pg.Client;

    beforeAll(async () => {
      const parsed = new URL(url!);
      parsed.searchParams.delete('schema');
      client = new pg.Client({ connectionString: parsed.toString() });
      await client.connect();
    });

    afterAll(async () => {
      await client.end();
    });

    it('crée le rôle app_runtime, sans connexion directe', async () => {
      const { rows } = await client.query<{ rolcanlogin: boolean }>(
        "SELECT rolcanlogin FROM pg_roles WHERE rolname = 'app_runtime'",
      );
      expect(rows).toEqual([{ rolcanlogin: false }]);
    });

    it('donne à app_runtime l’usage du schéma app, sans droit de création', async () => {
      const { rows } = await client.query<{ usage: boolean; create: boolean }>(
        "SELECT has_schema_privilege('app_runtime', 'app', 'USAGE') AS usage, has_schema_privilege('app_runtime', 'app', 'CREATE') AS create",
      );
      expect(rows[0]).toEqual({ usage: true, create: false });
    });

    describe('/dbup avec les droits réels de l’API', () => {
      // Deux utilisateurs de test : l'un rattaché au rôle app_runtime (comme l'utilisateur IAM), l'autre non.
      const MEMBER = 'e2e_runtime_member';
      const OUTSIDER = 'e2e_runtime_outsider';

      beforeAll(async () => {
        for (const role of [MEMBER, OUTSIDER]) {
          await client.query(`DROP ROLE IF EXISTS ${role}`);
          await client.query(`CREATE ROLE ${role} LOGIN PASSWORD 'e2e'`);
        }
        await client.query(`GRANT app_runtime TO ${MEMBER}`);
      });

      afterAll(async () => {
        for (const role of [MEMBER, OUTSIDER])
          await client.query(`DROP ROLE IF EXISTS ${role}`);
      });

      async function checkAs(user: string): Promise<unknown> {
        const parsed = new URL(url!);
        parsed.username = user;
        parsed.password = 'e2e';
        const prisma = new PrismaService(
          await createPrismaClient({ DATABASE_URL: parsed.toString() }),
        );
        const service = new DatabaseHealthService(prisma);
        vi.spyOn(service['logger'], 'error').mockImplementation(
          () => undefined,
        );
        try {
          return await service.check();
        } catch (error) {
          return error;
        } finally {
          await prisma.onModuleDestroy();
        }
      }

      it('répond OK pour un utilisateur membre de app_runtime', async () => {
        expect(await checkAs(MEMBER)).toEqual({ status: 'OK' });
      });

      it('répond 503 pour un utilisateur sans les droits de l’API', async () => {
        expect(await checkAs(OUTSIDER)).toMatchObject({ status: 503 });
      });
    });

    it('n’a aucune migration en échec', async () => {
      const { rows } = await client.query<{ failed: string }>(
        'SELECT count(*)::text AS failed FROM app._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL',
      );
      expect(rows[0].failed).toBe('0');
    });
  },
);
