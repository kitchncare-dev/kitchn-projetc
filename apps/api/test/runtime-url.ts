/** Rôle de connexion de l'API pendant les tests e2e : membre de app_runtime, comme l'utilisateur IAM en production. */
export const E2E_RUNTIME_ROLE = 'e2e_runtime';

/**
 * Adresse de la base pour l'API de test : même base que DATABASE_URL (propriétaire, pour les migrations),
 * mais avec le rôle e2e_runtime, soumis à la Row-Level Security (le propriétaire ne l'est pas).
 * La base de test doit accepter ce rôle sans mot de passe (authentification « trust » en CI).
 */
export function runtimeDatabaseUrl(ownerUrl: string): string {
  const url = new URL(ownerUrl);
  url.username = E2E_RUNTIME_ROLE;
  url.password = '';
  return url.toString();
}
