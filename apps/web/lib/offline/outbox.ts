import { del, entries, keys, set } from "idb-keyval";

import { deviceStores, pendingFiles } from "@/lib/offline/storage";

// File persistante des actions faites hors ligne (ADR 0013, sections 1, 5 et 6). Côté navigateur uniquement.
// Écrite à la main plutôt qu'avec les mutations en pause de TanStack Query (amendement de l'ADR, section 2) :
// une action en erreur ou une session perdue doit rester en file, et une action en cours à la fermeture de
// l'onglet doit être reprise (sans doublon grâce à sa clé Idempotency-Key).
//
// Seules les sortes enregistrées par registerOutboxHandler() peuvent être mises en file : une action « à
// confirmer en ligne » (envoyer une demande, accepter un devis…) n'a jamais de gestionnaire.

/** Résultat renvoyé par une action serveur : `kind` dit à la file quoi faire d'un échec. */
export type ActionFailure = {
  ok: false;
  message: string;
  field?: string;
  /** Tous les champs refusés (champ de l'API → message), pour les afficher en même temps. */
  fields?: Record<string, string>;
  /** session : se reconnecter ; unavailable : réessayer plus tard ; conflict / rejected : à voir par la personne. */
  kind: "session" | "unavailable" | "conflict" | "rejected";
};

export type OutboxStatus = "pending" | "sending" | "failed";

export type OutboxItem<V = unknown> = {
  id: string;
  kind: string;
  ownerId: string;
  /** Variables de l'action : jamais réécrites après la mise en file. */
  variables: V;
  /** Ce qui a déjà été créé lors d'un envoi partiel (identifiants), pour reprendre sans doublon. */
  progress: Record<string, unknown>;
  /** Fichiers rangés à part (pendingFiles), effacés avec l'action. */
  fileIds: string[];
  /** Libellé affiché (« Demande : chambre froide »). */
  label: string;
  status: OutboxStatus;
  error?: { message: string; kind: ActionFailure["kind"] };
  createdAt: number;
};

export type OutboxContext = {
  item: OutboxItem;
  /** Garde une étape réussie (identifiant créé) avant de continuer. */
  saveProgress: (progress: Record<string, unknown>) => Promise<void>;
};

export type OutboxHandler = {
  run: (context: OutboxContext) => Promise<{ ok: true } | ActionFailure>;
  /** Après un envoi réussi : début des clés du cache à relire (lectures devenues obsolètes). */
  invalidates: string[];
  /** Message de confirmation après l'envoi ; `null` : action discrète, sans notification (lecture…). */
  successMessage: (item: OutboxItem) => string | null;
};

const handlers = new Map<string, OutboxHandler>();

export function registerOutboxHandler(kind: string, handler: OutboxHandler) {
  handlers.set(kind, handler);
}

// Miroir en mémoire de la file, pour l'affichage (useSyncExternalStore).
let snapshot: OutboxItem[] = [];
// Rendu serveur et hydratation : toujours le même tableau vide (un nouveau à chaque appel ferait boucler React)
const SERVER_SNAPSHOT: OutboxItem[] = [];
let loaded = false;
const listeners = new Set<() => void>();

function publish(next: OutboxItem[]) {
  snapshot = next.sort((a, b) => a.createdAt - b.createdAt);
  for (const listener of listeners) listener();
}

export const outboxStore = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  getSnapshot: () => snapshot,
  getServerSnapshot: (): OutboxItem[] => SERVER_SNAPSHOT,
};

async function save(item: OutboxItem) {
  await set(item.id, item, deviceStores().outbox);
  publish([...snapshot.filter((other) => other.id !== item.id), item]);
}

async function drop(item: OutboxItem) {
  await del(item.id, deviceStores().outbox);
  await Promise.allSettled(item.fileIds.map((id) => pendingFiles.remove(id)));
  publish(snapshot.filter((other) => other.id !== item.id));
}

/** Charge la file de l'utilisateur. Une action « en cours » à la fermeture de l'onglet repasse en attente. */
export async function loadOutbox(ownerId: string) {
  const stored = (await entries<string, OutboxItem>(deviceStores().outbox)).map(([, item]) => item);
  const mine = stored
    .filter((item) => item.ownerId === ownerId)
    .map((item) => (item.status === "sending" ? { ...item, status: "pending" as const } : item));
  loaded = true;
  publish(mine);
  // Fichiers d'actions annulées et non rétablies : effacés au chargement suivant.
  const referenced = new Set(stored.flatMap((item) => item.fileIds));
  const files = await keys<string>(deviceStores().files);
  await Promise.allSettled(
    files.filter((id) => !referenced.has(id)).map((id) => pendingFiles.remove(id)),
  );
}

export async function enqueue<V>(
  input: Pick<OutboxItem<V>, "kind" | "ownerId" | "variables" | "fileIds" | "label">,
): Promise<OutboxItem<V>> {
  if (!handlers.has(input.kind)) throw new Error(`Action « ${input.kind} » non autorisée en file.`);
  const item: OutboxItem<V> = {
    ...input,
    id: crypto.randomUUID(),
    progress: {},
    status: "pending",
    createdAt: Date.now(),
  };
  await save(item as OutboxItem);
  void processOutbox();
  return item;
}

/**
 * Annule une action pas encore envoyée. Renvoie la copie retirée (pour « Rétablir »), ou `null` si l'envoi
 * a déjà commencé : l'action ne peut plus être retirée de la file.
 */
export async function cancelQueued(id: string): Promise<OutboxItem | null> {
  const item = snapshot.find((other) => other.id === id);
  if (!item || item.status === "sending" || Object.keys(item.progress).length > 0) return null;
  // Les fichiers sont gardés le temps de « Rétablir » : ils ne sont effacés qu'avec l'action.
  await del(item.id, deviceStores().outbox);
  publish(snapshot.filter((other) => other.id !== id));
  return item;
}

/** « Rétablir » après une annulation : l'action revient en file, avec ses variables et sa clé d'origine. */
export async function restoreQueued(item: OutboxItem) {
  await save({ ...item, status: "pending", error: undefined });
  void processOutbox();
}

/** « Réessayer » une action en échec (après correction côté serveur, ou nouvelle connexion). */
export async function retryQueued(id: string) {
  const item = snapshot.find((other) => other.id === id);
  if (!item) return;
  await save({ ...item, status: "pending", error: undefined });
  void processOutbox();
}

/** « Supprimer » une action en échec : elle n'est pas envoyée. */
export async function discardQueued(id: string) {
  const item = snapshot.find((other) => other.id === id);
  if (item && item.status !== "sending") await drop(item);
}

type RunnerHooks = {
  isOnline: () => boolean;
  /** Session perdue pendant l'envoi : la file s'arrête, la personne doit se reconnecter. */
  onSessionLost: () => void;
  onFailed: (item: OutboxItem) => void;
  onSucceeded: (item: OutboxItem, handler: OutboxHandler) => void;
};

let hooks: RunnerHooks | null = null;
let running = false;
let retryTimer: ReturnType<typeof setTimeout> | null = null;

export function configureOutboxRunner(next: RunnerHooks | null) {
  hooks = next;
}

/** Envoie les actions en attente, dans l'ordre, une à la fois (un seul onglet à la fois grâce à un verrou). */
export async function processOutbox(): Promise<void> {
  if (!hooks || !loaded || running || !hooks.isOnline()) return;
  running = true;
  try {
    const run = () => drain();
    if (typeof navigator !== "undefined" && "locks" in navigator)
      await navigator.locks.request("kitchn-outbox", run);
    else await run();
  } finally {
    running = false;
  }
}

async function drain() {
  while (hooks?.isOnline()) {
    const item = snapshot.find((other) => other.status === "pending");
    if (!item) return;
    const handler = handlers.get(item.kind);
    if (!handler) {
      await save({ ...item, status: "failed", error: { kind: "rejected", message: "Action inconnue." } });
      continue;
    }
    let current: OutboxItem = { ...item, status: "sending" };
    await save(current);
    let result: { ok: true } | ActionFailure;
    try {
      result = await handler.run({
        item: current,
        saveProgress: async (progress) => {
          current = { ...current, progress: { ...current.progress, ...progress } };
          await save(current);
        },
      });
    } catch {
      result = { ok: false, kind: "unavailable", message: "Le service ne répond pas pour le moment." };
    }

    if (result.ok) {
      await drop(current);
      hooks?.onSucceeded(current, handler);
      continue;
    }
    if (result.kind === "unavailable") {
      // Passager : l'action reste en attente, nouvel essai dans 30 s.
      await save({ ...current, status: "pending" });
      if (retryTimer) clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void processOutbox(), 30_000);
      return;
    }
    if (result.kind === "session") {
      await save({ ...current, status: "pending" });
      hooks?.onSessionLost();
      return;
    }
    // Conflit ou donnée refusée : le serveur fait foi, la saisie est gardée pour que la personne décide.
    const failed: OutboxItem = { ...current, status: "failed", error: { kind: result.kind, message: result.message } };
    await save(failed);
    hooks?.onFailed(failed);
  }
}
