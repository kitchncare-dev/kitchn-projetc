import type { PlateCode } from "./plate-code";

// Valeurs lues sur une plaque → champs de la fiche (F32, ADR 0030). Un champ vide est rempli ; un champ déjà saisi
// n'est jamais remplacé, la valeur lue est seulement proposée.

export const PLATE_FIELDS = ["type", "brand", "model", "serial", "power"] as const;
export type PlateField = (typeof PLATE_FIELDS)[number];
export type PlateValues = Partial<Record<PlateField, string>>;

const same = (a: string, b: string) => a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");

export function mergePlate(current: PlateValues, read: PlateValues): { fill: PlateValues; suggest: PlateValues } {
  const fill: PlateValues = {};
  const suggest: PlateValues = {};
  for (const field of PLATE_FIELDS) {
    const value = read[field]?.trim();
    if (!value) continue;
    const typed = current[field]?.trim() ?? "";
    if (!typed) fill[field] = value;
    else if (!same(typed, value)) suggest[field] = value;
  }
  return { fill, suggest };
}

/** Autre information de la plaque (tension, gaz, poids…), avec le libellé à afficher. */
export type PlateDetail = { label: string; value: string };
const MAX_DETAILS = 30;

/**
 * Ajoute les informations lues à celles de la fiche. Une valeur déjà là reste, sauf si elle vient telle quelle de la
 * lecture précédente (`previous`) : une photo reprise corrige la première.
 */
export function mergeDetails(current: PlateDetail[], read: PlateDetail[], previous: PlateDetail[] = []): PlateDetail[] {
  const find = (list: PlateDetail[], label: string) => list.find((item) => same(item.label, label));
  const kept = current.map((item) => (find(previous, item.label)?.value === item.value ? (find(read, item.label) ?? item) : item));
  return [...kept, ...read.filter((item) => !find(kept, item.label))].slice(0, MAX_DETAILS);
}

/** Liste à enregistrer : une valeur effacée retire l'information. */
export const keptDetails = (details: PlateDetail[]): PlateDetail[] =>
  details.map(({ label, value }) => ({ label, value: value.trim() })).filter(({ value }) => value);

/** Lettres et chiffres qu'une lecture d'image confond. */
const LOOKALIKE: Record<string, string> = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", G: "6", B: "8" };
const shape = (value: string) =>
  [...value.toUpperCase().replace(/[\s./-]/g, "")].map((char) => LOOKALIKE[char] ?? char).join("");

/** Valeur lue sur l'image, corrigée par un code sans libellé qui dit la même chose (« 0 » pris pour « O »). */
export function confirmWithCodes(value: string, codes: PlateCode[]): string {
  const match = codes.find((code) => code.raw && shape(code.raw) === shape(value));
  return match?.raw ?? value;
}

/** Marque, modèle et numéro de série connus : rien à demander au modèle. */
export const isComplete = (values: PlateValues) => Boolean(values.brand && values.model && values.serial);
