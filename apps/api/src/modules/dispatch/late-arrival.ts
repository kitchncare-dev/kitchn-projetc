/**
 * Technicien qui ne se présente pas (R24, décision du propriétaire du 2026-12-15) : règles pures, sans base.
 *
 * Au départ, l'arrivée est prévue à : départ + temps de parcours estimé + marge. Le temps de parcours est estimé
 * sans service externe (aucun fournisseur d'itinéraire n'est choisi, ADR à valider) : distance à vol d'oiseau ×
 * détour ÷ vitesse moyenne. La marge est le plus grand de `arrival_margin_minutes` et de `arrival_margin_percent`
 * du trajet. Une fois l'heure dépassée sans arrivée :
 * - le technicien se rapproche (position récente plus proche) : l'heure est recalculée, le restaurateur prévenu ;
 * - sinon : « Êtes-vous toujours en route ? », avec `late_reply_minutes` pour répondre ou progresser ;
 * - sans réponse ni progression : désistement, la demande est relancée sur toutes les zones.
 */

export type TravelRule = {
  travelSpeedKmh: number;
  travelDetourPercent: number;
  arrivalMarginMinutes: number;
  arrivalMarginPercent: number;
};

/** Une position compte comme actuelle pendant 2 minutes (une position par minute depuis la page de la mission). */
export const FRESH_POSITION_MS = 2 * 60_000;
/** Progression minimale entre deux contrôles : 300 m plus près de l'établissement. */
export const PROGRESS_MIN_M = 300;

/** Temps de parcours estimé, en minutes (arrondi à la minute supérieure). */
export function travelMinutes(distanceM: number, rule: TravelRule): number {
  const km = (Math.max(distanceM, 0) / 1000) * (rule.travelDetourPercent / 100);
  return Math.ceil((km / rule.travelSpeedKmh) * 60);
}

/** Arrivée prévue depuis `from`, distance inconnue : la marge seule. */
export function expectedArrival(
  from: Date,
  distanceM: number | null,
  rule: TravelRule,
): Date {
  const travel = distanceM === null ? 0 : travelMinutes(distanceM, rule);
  const margin = Math.max(
    rule.arrivalMarginMinutes,
    Math.ceil((travel * rule.arrivalMarginPercent) / 100),
  );
  return new Date(from.getTime() + (travel + margin) * 60_000);
}

export type LatePosition = { distanceM: number; at: Date };

export type LateState = {
  expectedArrivalAt: Date | null;
  lateCheckAt: Date | null;
  lateCheckDistanceM: number | null;
  /** Dernière position reçue */
  last: LatePosition | null;
  /** Position la plus récente d'au moins 5 minutes avant `last` (progression avant le premier contrôle) */
  earlier: LatePosition | null;
};

export type LateDecision =
  /** Rien à faire (pas encore en retard, ou réponse attendue) */
  | { kind: 'none' }
  /** Le technicien se rapproche : nouvelle arrivée prévue depuis sa position actuelle */
  | { kind: 'progress'; distanceM: number }
  /** Pas de progression visible : demander « toujours en route ? » */
  | { kind: 'ask'; distanceM: number | null }
  /** Délai de réponse écoulé, sans réponse ni progression : désistement */
  | { kind: 'withdraw' };

const fresh = (position: LatePosition | null, now: Date) =>
  position !== null &&
  now.getTime() - position.at.getTime() <= FRESH_POSITION_MS
    ? position
    : null;

/** Étape suivante du contrôle de retard, à chaque passage (chaque minute). */
export function nextLateStep(
  state: LateState,
  lateReplyMinutes: number,
  now: Date,
): LateDecision {
  if (!state.expectedArrivalAt || now < state.expectedArrivalAt)
    return { kind: 'none' };
  const current = fresh(state.last, now);
  if (!state.lateCheckAt) {
    const closer =
      current !== null &&
      state.earlier !== null &&
      state.earlier.distanceM - current.distanceM >= PROGRESS_MIN_M;
    return closer
      ? { kind: 'progress', distanceM: current.distanceM }
      : { kind: 'ask', distanceM: current?.distanceM ?? null };
  }
  if (current && current.at > state.lateCheckAt) {
    const reference = state.lateCheckDistanceM;
    if (reference === null || reference - current.distanceM >= PROGRESS_MIN_M)
      return { kind: 'progress', distanceM: current.distanceM };
  }
  if (now.getTime() - state.lateCheckAt.getTime() >= lateReplyMinutes * 60_000)
    return { kind: 'withdraw' };
  return { kind: 'none' };
}
