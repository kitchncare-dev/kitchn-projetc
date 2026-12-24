// Équipements du restaurateur (R10, R11, F08) : types, clés du cache et adresses des routes /bff, partagés
// entre le serveur (premier rendu) et le navigateur (cache client).

export const EQUIPMENT_PAGE_SIZE = 50;
/** Appareils identiques ajoutés en une fois (limite de l'API pour un lot). */
export const MAX_QUANTITY = 20;

export type ThermalClass = "HOT" | "COLD";

export type EquipmentSummary = {
  id: string;
  establishment: { id: string; name: string };
  library: { id: string; name: string };
  display_name: string;
  thermal_class: ThermalClass;
  /** Type du catalogue ; absent des copies gardées sur l'appareil avant le 2026-12-24. */
  equipment_type?: { name: string } | null;
  custom_type_name?: string | null;
  brand: { name: string } | null;
  custom_brand_name: string | null;
  model: string | null;
  serial_number: string | null;
  location_in_establishment: string | null;
  archived_at: string | null;
  allowed_actions: string[];
  created_at: string;
};

export type EquipmentPage = {
  items: EquipmentSummary[];
  total: number;
  /** Heure de lecture côté serveur (ms) : la plus récente des deux copies (serveur, cache) l'emporte. */
  fetchedAt: number;
};

export type Library = {
  id: string;
  establishment_id: string;
  establishment_name: string;
  name: string;
  equipment_count: number;
};

export type EquipmentFilters = {
  /** Établissement courant (menu du profil) ; absent : aucun établissement accessible. */
  establishmentId: string | undefined;
  libraryId: string | undefined;
  archived: boolean;
  q: string;
  page: number;
};

export const THERMAL_LABEL: Record<ThermalClass, string> = { HOT: "Chaud", COLD: "Froid" };

/** Toutes les listes commencent par EQUIPMENT_KEY (relues ensemble après un ajout ou un archivage). */
export const EQUIPMENT_KEY = "equipment";
export const equipmentKey = (organizationId: string, filters: EquipmentFilters) =>
  [EQUIPMENT_KEY, organizationId, filters.establishmentId ?? "all", filters.libraryId ?? "all", filters.archived, filters.q, filters.page] as const;

export const catalogTypeKey = (typeId: string) => ["catalog-type", typeId] as const;
export const brandSuggestionsKey = (typeId: string | null, q: string) => ["catalog-brands", typeId ?? "all", q] as const;

export function parsePage(value: string | null | undefined): number {
  return Math.max(1, Math.floor(Number(value)) || 1);
}

/** Recherche reçue (1 à 100 caractères), ou chaîne vide. */
export function parseSearch(value: string | null | undefined): string {
  const q = (value ?? "").trim();
  return q.length > 100 ? q.slice(0, 100) : q;
}

/** Adresse de la route /bff de la liste (l'organisation vient de la session, jamais du navigateur). */
export function equipmentBffPath(filters: EquipmentFilters): string {
  const params = new URLSearchParams();
  if (filters.establishmentId) params.set("etablissement", filters.establishmentId);
  if (filters.libraryId) params.set("bibliotheque", filters.libraryId);
  if (filters.archived) params.set("archives", "1");
  if (filters.q) params.set("q", filters.q);
  if (filters.page > 1) params.set("page", String(filters.page));
  const query = params.toString();
  return query ? `/bff/equipements?${query}` : "/bff/equipements";
}

/** Adresse de la page R10 pour ces filtres (sans recherche ni page : gardées dans l'écran). */
export function equipmentHref(libraryId: string | undefined, archived: boolean): string {
  const params = new URLSearchParams();
  if (libraryId) params.set("bibliotheque", libraryId);
  if (archived) params.set("archives", "1");
  const query = params.toString();
  return query ? `/equipements?${query}` : "/equipements";
}

/** Ligne de détail : marque, modèle, emplacement. */
export function equipmentDetail(item: EquipmentSummary): string {
  return [item.brand?.name ?? item.custom_brand_name, item.model, item.location_in_establishment]
    .filter(Boolean)
    .join(" · ");
}
