import { Logger } from '@nestjs/common';

/** Durée maximale d'une vidéo (décision du propriétaire du 2026-12-21, ADR 0026). */
export const VIDEO_MAX_DURATION_S = 45;
/** Taille maximale d'une source envoyée par le navigateur (ADR 0026). */
export const VIDEO_MAX_SOURCE_BYTES = 500 * 1024 * 1024;
/** Vidéos au plus par demande (comptées aussi dans les pièces jointes) et par conversation. */
export const MAX_REQUEST_VIDEOS = 3;
export const MAX_CONVERSATION_VIDEOS = 10;
/** Types de source acceptés à la préparation (le type réel est vérifié par le job, d'après la signature). */
export const VIDEO_SOURCE_TYPES = new Set([
  'video/mp4',
  'video/quicktime',
  'video/webm',
  'video/x-matroska',
]);

/**
 * Vidéos (ADR 0026) :
 * - `cloud` : bucket des sources et job Cloud Run connus (variables posées par Terraform) ;
 * - `memory` : hors de Cloud Run (local, tests, CI), sources en mémoire et lancement sans effet ;
 * - null : sur Cloud Run sans ces variables, la fonction est indisponible (l'interface cache le bouton).
 */
export type VideoConfig =
  | {
      mode: 'cloud';
      uploadsBucket: string;
      /** Nom complet du job : projects/<projet>/locations/<région>/jobs/<job> */
      job: string;
      /** Origine du site, seule autorisée à envoyer à la session de dépôt (CORS) */
      origin: string;
    }
  | { mode: 'memory'; origin: string | null };

const JOB_NAME =
  /^projects\/[a-z0-9-]+\/locations\/[a-z0-9-]+\/jobs\/[a-z0-9-]+$/;

export function resolveVideoConfig(
  env: NodeJS.ProcessEnv = process.env,
): VideoConfig | null {
  const bucket = env.VIDEO_UPLOADS_BUCKET?.trim();
  const job = env.VIDEO_JOB?.trim();
  const origin = env.WEB_APP_URL?.trim().replace(/\/+$/, '') || null;
  const onCloudRun = env.ENV === 'dev' || env.ENV === 'prod';
  if (bucket && job) {
    if (!JOB_NAME.test(job))
      throw new Error(
        'VIDEO_JOB invalide : projects/<projet>/locations/<région>/jobs/<job> attendu (ADR 0026).',
      );
    if (!origin)
      throw new Error(
        'WEB_APP_URL est obligatoire pour les vidéos : origine autorisée à envoyer (ADR 0026).',
      );
    return { mode: 'cloud', uploadsBucket: bucket, job, origin };
  }
  if (onCloudRun) {
    new Logger('VideoConfig').warn(
      'VIDEO_UPLOADS_BUCKET ou VIDEO_JOB absente : vidéos indisponibles (Terraform pas encore appliqué, ADR 0026).',
    );
    return null;
  }
  return { mode: 'memory', origin };
}
