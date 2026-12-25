import "server-only";

import { cacheLife } from "next/cache";
import { connection } from "next/server";

import { PRELOAD_PARAM } from "@/lib/offline/preload-param";

// Pages préchargées (ADR 0027) : une carte à l'écran pointe vers `/demandes/{id}?maj=<version>`, et la version change à
// chaque événement. Les données de cette adresse, et d'elle seule, sont gardées par le navigateur : la page s'affiche
// au clic sans attendre. Une navigation ordinaire, sans `maj`, lit toujours l'API.

/** Durée de vie d'une copie dans le navigateur (jamais sur le serveur). */
const AHEAD_SECONDS = 300;

export type PageSearch = Promise<Record<string, string | string[] | undefined>>;

/**
 * Lit les données d'une page, préchargées ou non. `load` est une fonction « use cache: private » qui renvoie `null` si
 * la lecture est incomplète (session expirée, API en erreur) : rien n'est alors gardé, tout est relu au clic.
 */
export async function readAhead<T>(
  search: PageSearch,
  ahead: (version: string) => Promise<T | null>,
  read: () => Promise<T>,
): Promise<{ data: T; version: string | null }> {
  const version = (await search)[PRELOAD_PARAM];
  if (typeof version === "string") {
    const data = await ahead(version);
    if (data !== null) return { data, version };
    await connection();
  }
  return { data: await read(), version: null };
}

/** À appeler dans la fonction « use cache: private » d'une page. */
export function keepAhead() {
  cacheLife({ stale: AHEAD_SECONDS, revalidate: AHEAD_SECONDS, expire: AHEAD_SECONDS * 2 });
}
