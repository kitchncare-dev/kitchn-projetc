import pg from 'pg';
import { currentRlsUserId } from './request-context.js';

/** Paramètre de session lu par les politiques RLS (fonction app.current_user_id()). */
export const RLS_USER_SETTING = 'app.user_id';

type ContextClient = pg.PoolClient & { rlsUserId?: string };
type ConnectCallback = (
  err: Error | undefined,
  client: pg.PoolClient | undefined,
  done: (release?: unknown) => void,
) => void;

/**
 * Pool pg qui pose l'utilisateur de la requête sur chaque connexion réservée (Row-Level Security, ADR 0007).
 * Prisma réserve une connexion pour chaque requête et pour chaque transaction : le paramètre est donc
 * toujours celui de la requête en cours, et une connexion réutilisée ne garde jamais l'utilisateur précédent.
 * Le paramètre n'est réécrit que s'il change (économie d'un aller-retour).
 */
export class RlsPool extends pg.Pool {
  override connect(): Promise<pg.PoolClient>;
  override connect(callback: ConnectCallback): void;
  override connect(callback?: ConnectCallback): Promise<pg.PoolClient> | void {
    // Lu immédiatement : la file d'attente du pool peut rappeler plus tard, hors du contexte de la requête
    const userId = currentRlsUserId();
    if (!callback) {
      return super.connect().then(async (client) => {
        try {
          await applyUser(client, userId);
          return client;
        } catch (error) {
          client.release(error as Error);
          throw error;
        }
      });
    }
    super.connect((err, client, done) => {
      if (err || !client) {
        callback(err, client, done);
        return;
      }
      applyUser(client, userId).then(
        () => callback(undefined, client, done),
        (error: Error) => {
          done(error);
          callback(error, undefined, () => undefined);
        },
      );
    });
  }
}

async function applyUser(client: ContextClient, userId: string): Promise<void> {
  if (client.rlsUserId === userId) return;
  await client.query('SELECT set_config($1, $2, false)', [
    RLS_USER_SETTING,
    userId,
  ]);
  client.rlsUserId = userId;
}
