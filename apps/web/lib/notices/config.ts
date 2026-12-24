// Rappels qu'on peut masquer (docs/web/direction-artistique.md, règle 4) : chaque rappel revient après son délai.
// Le cookie porte l'identifiant du compte : le masquer ne le masque pas pour une autre personne sur le même appareil.

export const NOTICES = {
  /** Profil technicien verrouillé (refusé, organisation suspendue) : T03, T04, T05. */
  "profil-verrouille": { days: 1 },
  /** Le technicien ne reçoit pas de nouvelle proposition (T10). */
  "sans-proposition": { days: 1 },
} as const;

export type NoticeKey = keyof typeof NOTICES;

export const noticeCookie = (key: NoticeKey) => `kitchn_rappel_${key}`;

export const hideLabel = (key: NoticeKey) => {
  const days = NOTICES[key].days;
  return days === 1 ? "Masquer jusqu'à demain" : `Masquer pendant ${days} jours`;
};
