import { Logger } from '@nestjs/common';
import type { RedisOptions } from 'bullmq';

/** Files de tâches (BullMQ, ADR 0010). */
export const MAIL_QUEUE = 'mail';
export const MAINTENANCE_QUEUE = 'maintenance';
/** File de la diffusion des demandes (F14) : tâche périodique qui fait avancer les vagues. */
export const DISPATCH_QUEUE = 'dispatch';
/** File des devis (F15) : tâche périodique qui applique les délais (choix du restaurateur, planification). */
export const QUOTES_QUEUE = 'quotes';
/** File des interventions (F16) : relance du technicien toutes les 3 h tant que l'intervention n'est pas terminée. */
export const INTERVENTIONS_QUEUE = 'interventions';
/** File des fichiers : analyse antivirus après un dépôt, et balayage toutes les 5 minutes (ADR 0028). */
export const FILES_QUEUE = 'files';
/** Messages en attente à faire partir (F22). */
export const MESSAGES_QUEUE = 'messages';

/**
 * Connexion à Redis (Memorystore, ADR 0010) : REDIS_HOST, REDIS_PORT, REDIS_AUTH (mot de passe AUTH) et
 * REDIS_CA_CERT (certificat de l'autorité de Memorystore : connexion TLS), posés par Terraform.
 * Obligatoire sur Cloud Run (ENV = dev ou prod) ; en local, en test et en CI, null = envois traités sur place.
 */
export function resolveRedisOptions(
  env: NodeJS.ProcessEnv = process.env,
): RedisOptions | null {
  const host = env.REDIS_HOST?.trim();
  if (!host) {
    if (env.ENV === 'dev' || env.ENV === 'prod')
      throw new Error(
        'REDIS_HOST est obligatoire sur Cloud Run (Memorystore créé par Terraform, ADR 0010).',
      );
    new Logger('RedisConfig').warn(
      'REDIS_HOST absente : e-mails envoyés sur place, sans file (local, test ou CI uniquement).',
    );
    return null;
  }
  const port = Number(env.REDIS_PORT ?? 6379);
  if (!Number.isInteger(port) || port <= 0)
    throw new Error('REDIS_PORT invalide');
  const ca = env.REDIS_CA_CERT?.trim();
  return {
    host,
    port,
    password: env.REDIS_AUTH?.trim() || undefined,
    tls: ca ? { ca } : undefined,
    // Exigé par BullMQ pour les workers : les commandes bloquantes ne doivent pas échouer après N essais
    maxRetriesPerRequest: null,
  };
}
