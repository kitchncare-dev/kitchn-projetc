// Actions de la file terminées pendant cette visite (ADR 0013, interface optimiste). Une lecture en cache faite
// avant la fin d'une action ne la contient pas encore : la vue applique l'action tant que la lecture est plus
// ancienne, ce qui évite qu'une ligne archivée ou une notification lue réapparaisse le temps de relire.
// En mémoire seulement : après un rechargement, les lectures sont de toute façon plus récentes.

type Done = { kind: string; at: number };

const done = new Map<string, Done>();

/** Note la fin réussie d'une action sur une entité (« equipment:<id> », « notification:<id> »…). */
export function recordDone(entity: string, kind: string) {
  done.set(entity, { kind, at: Date.now() });
}

/** Dernière action terminée sur l'entité après `since` (ms), ou `undefined`. */
export function doneAfter(entity: string, since: number): string | undefined {
  const entry = done.get(entity);
  return entry && entry.at > since ? entry.kind : undefined;
}

/** Entités dont le nom commence par `prefix` et dont une action s'est terminée après `since`. */
export function doneSince(prefix: string, since: number): string[] {
  const found: string[] = [];
  for (const [entity, entry] of done) if (entity.startsWith(prefix) && entry.at > since) found.push(entity.slice(prefix.length));
  return found;
}
