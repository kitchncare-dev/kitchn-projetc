/**
 * Rôle du processus lancé par l'image (CMD « node dist/main.js ») : l'API, ou le worker si APP_PROCESS=worker
 * (service my-api-worker, ADR 0010). Une variable plutôt qu'une commande dédiée : l'image provisoire de Terraform
 * (« hello ») démarre ainsi sans erreur à la création du service.
 */
export function isWorkerProcess(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.APP_PROCESS?.trim().toLowerCase() === 'worker';
}
