// Type de lieu d'un établissement (F04, 2026-12-10) : choisi à l'inscription ou dans la fiche (R21), montré au
// technicien avec la proposition. Mêmes valeurs que l'API (`ESTABLISHMENT_KINDS`).

export const ESTABLISHMENT_KINDS = [
  "RESTAURANT",
  "BAR_CAFE",
  "HOTEL",
  "SCHOOL_CANTEEN",
  "COMPANY_CANTEEN",
  "HEALTHCARE_CANTEEN",
  "DARK_KITCHEN",
  "CATERER",
  "BAKERY",
  "OTHER",
] as const;

export type EstablishmentKind = (typeof ESTABLISHMENT_KINDS)[number];

const LABELS: Record<EstablishmentKind, string> = {
  RESTAURANT: "Restaurant",
  BAR_CAFE: "Bar ou café",
  HOTEL: "Hôtel",
  SCHOOL_CANTEEN: "Cantine scolaire",
  COMPANY_CANTEEN: "Cantine d'entreprise",
  HEALTHCARE_CANTEEN: "Restauration en établissement de santé",
  DARK_KITCHEN: "Dark kitchen",
  CATERER: "Traiteur",
  BAKERY: "Boulangerie",
  OTHER: "Autre",
};

export function establishmentKindLabel(kind: string | null | undefined): string | null {
  return kind && kind in LABELS ? LABELS[kind as EstablishmentKind] : null;
}

export const ESTABLISHMENT_KIND_OPTIONS = ESTABLISHMENT_KINDS.map((value) => ({ value, label: LABELS[value] }));

export const isEstablishmentKind = (value: string): value is EstablishmentKind =>
  (ESTABLISHMENT_KINDS as readonly string[]).includes(value);

/** Aide sous le champ « Consignes d'accès » : exemples concrets selon les lieux. */
export const ACCESS_INSTRUCTIONS_HELP =
  "Par exemple : « Se présenter à l'accueil et demander le chef », « Monter directement au 3e étage, cuisine au fond », « Dark kitchen : entrée par la porte de service, pas de salle ». Visibles par le technicien une fois la demande acceptée. Une photo de l'entrée peut aussi être ajoutée sur la fiche de l'établissement.";
