// Audiences des événements (ADR 0027) : à qui un changement est annoncé. Mêmes règles que les lectures : un membre
// limité à certains établissements ne reçoit rien des autres ; dans une équipe, le technicien concerné et ceux qui
// gèrent l'équipe. Code pur.

export const audience = {
  user: (userId: string) => `user:${userId}`,
  /** Membres de l'organisation cliente qui voient tous ses établissements */
  customer: (organizationId: string) => `customer:${organizationId}`,
  /** Membres à qui cet établissement est attribué */
  establishment: (establishmentId: string) =>
    `establishment:${establishmentId}`,
  /** Membres qui gèrent l'équipe du technicien */
  team: (organizationId: string) => `team:${organizationId}`,
};
