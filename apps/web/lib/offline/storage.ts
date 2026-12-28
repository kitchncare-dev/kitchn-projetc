import { clear, createStore, del, get, set, type UseStore } from "idb-keyval";

// Données gardées sur l'appareil (ADR 0013, section 3). Côté navigateur uniquement. Jamais de jeton ici.
// Une base IndexedDB par usage : idb-keyval n'ouvre qu'un magasin par base.

let stores: { cache: UseStore; outbox: UseStore; files: UseStore; messages: UseStore; meta: UseStore } | null = null;

/** Magasins IndexedDB, créés à la première utilisation (jamais pendant le rendu serveur). */
export function deviceStores() {
  stores ??= {
    cache: createStore("kitchn-cache", "keyval"),
    outbox: createStore("kitchn-outbox", "keyval"),
    files: createStore("kitchn-files", "keyval"),
    messages: createStore("kitchn-messages", "keyval"),
    meta: createStore("kitchn-meta", "keyval"),
  };
  return stores;
}

/** Préfixe des caches du service worker (public/sw.js). */
export const SW_CACHE_PREFIX = "kitchn-";

const OWNER_KEY = "owner";

export async function readOwner(): Promise<string | undefined> {
  return get<string>(OWNER_KEY, deviceStores().meta);
}

export async function writeOwner(ownerId: string): Promise<void> {
  await set(OWNER_KEY, ownerId, deviceStores().meta);
}

/** Pages et données gardées par le service worker. */
async function clearServiceWorkerCaches(): Promise<void> {
  if (typeof caches === "undefined") return;
  const names = await caches.keys();
  await Promise.all(
    names.filter((name) => name.startsWith(SW_CACHE_PREFIX)).map((name) => caches.delete(name)),
  );
}

const purgeListeners = new Set<() => void>();

/** Appelé quand tout est effacé : à qui garde aussi une copie en mémoire de l'oublier. */
export function onPurge(listener: () => void) {
  purgeListeners.add(listener);
}

/**
 * Efface ce que l'appareil garde de l'utilisateur.
 * - `everything` : déconnexion, autre utilisateur sur l'appareil, données trop anciennes ;
 * - `reads` : session perdue (401) : lectures et pages effacées, actions en attente gardées (avec leur
 *   propriétaire) pour reprendre si le même utilisateur se reconnecte.
 */
export async function purgeDevice(scope: "everything" | "reads"): Promise<void> {
  const { cache, outbox, files, messages, meta } = deviceStores();
  const tasks = [clear(cache), clearServiceWorkerCaches()];
  if (scope === "everything") {
    for (const listener of purgeListeners) listener();
    tasks.push(clear(outbox), clear(files), clear(messages), clear(meta));
    clearLocalDrafts();
  }
  await Promise.allSettled(tasks);
}

/** Brouillons gardés dans `localStorage` sous le préfixe `kitchn:` (devis en cours de saisie…). */
function clearLocalDrafts() {
  try {
    const keys = Array.from({ length: window.localStorage.length }, (_, index) => window.localStorage.key(index));
    for (const key of keys) if (key?.startsWith("kitchn:")) window.localStorage.removeItem(key);
  } catch {
    // stockage indisponible : rien à effacer
  }
}

/** Fichiers en attente d'envoi (photos), rangés à part : le cache ne sérialise pas les Blob. */
export const pendingFiles = {
  put: (id: string, file: Blob) => set(id, file, deviceStores().files),
  get: (id: string) => get<Blob>(id, deviceStores().files),
  remove: (id: string) => del(id, deviceStores().files),
};
