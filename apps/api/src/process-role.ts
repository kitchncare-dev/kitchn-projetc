/**
 * Rôle du processus lancé par l'image (CMD « node dist/main.js ») selon APP_PROCESS : l'API par défaut, le worker
 * (`worker`, service my-api-worker, ADR 0010) ou le job de conversion des vidéos (`video`, job my-api-video,
 * ADR 0026). Une variable plutôt qu'une commande dédiée : l'image provisoire de Terraform (« hello ») démarre ainsi
 * sans erreur à la création du service.
 */
export type ProcessRole = 'api' | 'worker' | 'video';

export function processRole(env: NodeJS.ProcessEnv = process.env): ProcessRole {
  const value = env.APP_PROCESS?.trim().toLowerCase();
  return value === 'worker' || value === 'video' ? value : 'api';
}

export function isWorkerProcess(env: NodeJS.ProcessEnv = process.env): boolean {
  return processRole(env) === 'worker';
}
