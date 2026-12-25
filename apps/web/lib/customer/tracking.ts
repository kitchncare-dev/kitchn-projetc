// Suivi léger d'une demande (R03) : une seule relecture périodique par écran, partagée entre la page (faut-il la
// relire ?) et la pastille des messages non lus.

export type TrackingPace = "SEARCH" | "ACTIVE" | "IDLE" | "FINAL";
export type Tracking = { status: string; fingerprint: string; unread_count: number; pace: TrackingPace };

/** `startedAt` : début de la relecture, pour qu'une lecture enregistrée entre-temps l'emporte. */
type UnreadListener = (count: number, startedAt: number) => void;

const listeners = new Map<string, Set<UnreadListener>>();

export function publishUnread(requestId: string, count: number, startedAt: number) {
  listeners.get(requestId)?.forEach((listener) => listener(count, startedAt));
}

export function subscribeUnread(requestId: string, listener: UnreadListener): () => void {
  const set = listeners.get(requestId) ?? new Set();
  listeners.set(requestId, set.add(listener));
  return () => {
    set.delete(listener);
    if (set.size === 0) listeners.delete(requestId);
  };
}
