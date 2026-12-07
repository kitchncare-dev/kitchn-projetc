import {
  saveAvailability,
  saveSkills,
  type AvailabilityInput,
  type SkillsInput,
} from "@/lib/technician/coverage-actions";
import { cancelQueued, enqueue, outboxStore, type OutboxHandler, type OutboxItem } from "@/lib/offline/outbox";

// Compétences (T03) et horaires (T05) mis en file sans réseau (ADR 0013) : un remplacement complet, qui ne
// prévient personne et n'engage aucun prix. Seul le dernier compte : une nouvelle version en attente remplace
// la précédente, pas encore envoyée.

export const SKILLS_KIND = "technician-skills";
export const AVAILABILITY_KIND = "technician-availability";

export const skillsHandler: OutboxHandler = {
  invalidates: [],
  successMessage: () => "Compétences enregistrées",
  run: async ({ item }) => saveSkills(item.variables as SkillsInput),
};

export const availabilityHandler: OutboxHandler = {
  invalidates: [],
  successMessage: () => "Horaires enregistrés",
  run: async ({ item }) => saveAvailability(item.variables as AvailabilityInput),
};

/** Dernière version en attente pour cette personne (pour l'afficher à la place de celle du serveur). */
export function queuedVersion<V>(items: OutboxItem[], kind: string, ownerId: string): OutboxItem<V> | undefined {
  return items.filter((item) => item.kind === kind && item.ownerId === ownerId).at(-1) as OutboxItem<V> | undefined;
}

/** Retire les versions en file pas encore parties (ou refusées) : une version plus récente les remplace. */
export async function dropQueued(kind: string, ownerId: string) {
  const older = outboxStore.getSnapshot().filter((item) => item.kind === kind && item.ownerId === ownerId);
  await Promise.all(older.map((item) => cancelQueued(item.id)));
}

/** Met en file la nouvelle version et retire les versions plus anciennes pas encore parties. */
export async function queueReplacement<V>(kind: string, ownerId: string, variables: V, label: string) {
  await dropQueued(kind, ownerId);
  return enqueue<V>({ kind, ownerId, variables, fileIds: [], label });
}
