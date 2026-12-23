/**
 * En-tête à joindre aux appels qui ouvrent ou renouvellent une session (connexion, inscription, `refresh`) :
 * le navigateur de la personne, à la place de celui du serveur Next.js. L'API l'enregistre avec la session ;
 * « Mon compte » en tire le nom des appareils (« Chrome sur Android »).
 */
export function browserHeaders(incoming: Pick<Headers, "get">): Record<string, string> {
  const agent = incoming.get("user-agent");
  return agent ? { "user-agent": agent } : {};
}
