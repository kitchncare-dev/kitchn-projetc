// Pièces détachées (F31) : proposées par le service technique d'un CHR, cherchées par tout utilisateur connecté.
// Ni réservation ni paiement sur la plateforme : on appelle le contact pour obtenir la pièce.

export type SparePartCondition = "NEW" | "USED";

export const CONDITION_LABEL: Record<SparePartCondition, string> = {
  NEW: "Neuve",
  USED: "Occasion",
};

/** Permission de publier ses pièces (propriétaire du service technique d'un CHR). */
export const SPARE_PART_MANAGE = "spare_part.manage";

export type SparePart = {
  id: string;
  name: string;
  reference: string | null;
  brand: string | null;
  equipment_type: { id: string; name: string } | null;
  condition: SparePartCondition;
  quantity: number;
  price_cents: number | null;
  description: string | null;
  has_photo: boolean;
  place: { postal_code: string; city: string; department_code: string };
  distance_km: number | null;
  seller_name: string;
  updated_at: string;
};

export type SparePartsPage = {
  items: SparePart[];
  total: number;
  /** Point de départ des distances ; null : inconnu, pas de tri par distance. */
  distance_from: "ESTABLISHMENT" | "SERVICE_AREA" | "DEPOT" | null;
};

export type SparePartContact = {
  seller_name: string;
  contact_name: string;
  contact_phone: string;
  address_line1: string;
  postal_code: string;
  city: string;
  /** Lieu localisé : carte et « Y aller » ; null si l'adresse n'a pas été trouvée. */
  latitude: number | null;
  longitude: number | null;
};

export type OwnSparePart = Omit<SparePart, "place" | "distance_km" | "seller_name"> & {
  address_line1: string;
  postal_code: string;
  city: string;
  contact_name: string;
  contact_phone: string;
  /** Référence dans le logiciel de stock du CHR (pièce importée) */
  external_ref: string | null;
  located: boolean;
  visible: boolean;
  allowed_actions: string[];
};

/** Valeurs données aux pièces créées par un import (lieu de retrait, contact, état). */
export type SparePartImportSettings = {
  address_line1: string;
  postal_code: string;
  city: string;
  contact_name: string;
  contact_phone: string;
  default_condition: SparePartCondition;
};

/** Import et synchronisation : réglages et jeton (sans sa valeur, montrée une seule fois à la création). */
export type SparePartIntegration = {
  settings: (SparePartImportSettings & { located: boolean }) | null;
  token: { hint: string; created_at: string; last_used_at: string | null } | null;
  max_items_per_call: number;
};

export type SparePartImportReport = {
  dry_run: boolean;
  created: number;
  updated: number;
  unchanged: number;
  ignored: number;
  rejected: number;
  errors: { line: number; external_ref: string | null; message: string }[];
  changes: { line: number; external_ref: string; name: string; action: "create" | "update" | "ignore"; quantity: number }[];
};

/** Lieu de retrait proposé à la saisie d'une pièce, avec le contact à appeler s'il est connu. */
export type PickupPlace = {
  id: string;
  label: string;
  address_line1: string;
  postal_code: string;
  city: string;
  contact_name: string;
  contact_phone: string;
};
export type PickupValues = Omit<PickupPlace, "id" | "label">;

/** Même adresse, à la casse et aux espaces près. */
export const samePlace = (
  a: Pick<PickupPlace, "address_line1" | "postal_code" | "city">,
  b: Pick<PickupPlace, "address_line1" | "postal_code" | "city">,
) => {
  const key = (p: typeof a) => `${p.address_line1} ${p.postal_code} ${p.city}`.toLowerCase().replace(/[\s,]+/g, " ").trim();
  return key(a) === key(b);
};

/** Saisie d'une pièce (formulaire) : le prix est en euros, converti en centimes par l'action. */
export type SparePartInput = {
  name: string;
  reference: string;
  brand: string;
  condition: SparePartCondition;
  quantity: string;
  price: string;
  description: string;
  address_line1: string;
  postal_code: string;
  city: string;
  contact_name: string;
  contact_phone: string;
};

/** Le propriétaire d'un service technique de CHR publie ses pièces. */
export function sellsSpareParts(organization: { permissions: string[]; technician_structure?: string | null }): boolean {
  return organization.permissions.includes(SPARE_PART_MANAGE) && organization.technician_structure === "CHR";
}

/** « 45,50 » ou « 45.5 » → 4550 ; vide → null ; illisible → undefined. */
export function parseEuros(value: string): number | null | undefined {
  const cleaned = value.replace(/\s|€/g, "").replace(",", ".");
  if (cleaned === "") return null;
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return undefined;
  return Math.round(Number(cleaned) * 100);
}

export function centsToInput(cents: number | null): string {
  return cents === null ? "" : (cents / 100).toFixed(2).replace(".", ",");
}
