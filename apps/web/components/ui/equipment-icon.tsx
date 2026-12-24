import { cn } from "cn";
import type { ReactNode } from "react";

// Pictogrammes d'équipement (demande du propriétaire, 2026-12-24) : l'appareil vu de face, au trait, comme sur un
// plan de cuisiniste. Ils servent à retrouver un appareil d'un coup d'œil dans une liste ; le nom est toujours écrit.
// Le dessin se déduit du nom du type (catalogue ou saisie libre) : aucun nouveau champ à remplir.

export type EquipmentKind =
  | "oven"
  | "range"
  | "fryer"
  | "griddle"
  | "pot"
  | "dishwasher"
  | "coffee"
  | "ice"
  | "blast"
  | "coldroom"
  | "fridge"
  | "counter"
  | "display"
  | "chest"
  | "compressor"
  | "machine";

/** Du plus précis au plus général : la première règle qui correspond l'emporte. */
const RULES: [RegExp, EquipmentKind][] = [
  [/glacon|glace a|machine a glace/, "ice"],
  [/cellule|surgel/, "blast"],
  [/chambre/, "coldroom"],
  [/vitrine/, "display"],
  [/coffre|bahut/, "chest"],
  [/groupe|compresseur|condenseur/, "compressor"],
  [/table|saladette|arriere-bar|desserte|tour refrig/, "counter"],
  [/refriger|congel|cave a vin|frigo|froid/, "fridge"],
  [/lave|plonge/, "dishwasher"],
  [/cafe|expresso|espresso|percolateur|moulin/, "coffee"],
  [/friteuse/, "fryer"],
  [/grill|plancha|salamandre|crepiere|gaufrier|toaster/, "griddle"],
  [/piano|fourneau|feux|plaque|induction|wok/, "range"],
  [/marmite|cuiseur|bain-marie|sauteuse/, "pot"],
  [/four|micro-onde|maintien|etuve/, "oven"],
];

export function equipmentKind(name: string | null | undefined): EquipmentKind {
  const text = (name ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
  return RULES.find(([pattern]) => pattern.test(text))?.[1] ?? "machine";
}

const DRAWINGS: Record<EquipmentKind, ReactNode> = {
  oven: (
    <>
      <path d="M4 3.5h24v24H4zM4 9.5h24M7.5 28v1.5M24.5 28v1.5" />
      <path d="M8 14.5h16v9H8zM8 12h16" />
      <path d="M7.5 6.5h5M20 6.5h.01M24 6.5h.01" />
    </>
  ),
  range: (
    <>
      <path d="M4 9.5h24v18H4zM4 14.5h24M7.5 28v1.5M24.5 28v1.5" />
      <path d="M6 6.5h8M18 6.5h8M7 6.5v3M13 6.5v3M19 6.5v3M25 6.5v3" />
      <path d="M8 12h.01M13.3 12h.01M18.7 12h.01M24 12h.01M8 18h16v6H8z" />
    </>
  ),
  fryer: (
    <>
      <path d="M5 12.5h22v15H5zM8.5 28v1.5M23.5 28v1.5M5 17.5h22" />
      <path d="M8 12V8.5h6V12M18 12V8.5h6V12M11 8.5V3.5M21 8.5V3.5" />
      <path d="M10 22.5h4M18 22.5h4M9 15h.01M23 15h.01" />
    </>
  ),
  griddle: (
    <>
      <path d="M4 12.5h24v5H4zM6.5 17.5v11M25.5 17.5v11M6.5 24h19" />
      <path d="M7 9v3M11.5 9v3M16 9v3M20.5 9v3M25 9v3M12 15h.01M20 15h.01" />
    </>
  ),
  pot: (
    <>
      <path d="M6 12.5h20v13a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2zM4 9.5h24v3H4zM14 6.5h4v3h-4z" />
      <path d="M6 17H3v4h3M26 17h3v4h-3" />
    </>
  ),
  dishwasher: (
    <>
      <path d="M6 3.5h20v13H6zM4 16.5h24v4H4zM6.5 20.5v8M25.5 20.5v8M6.5 25.5h19" />
      <path d="M10 7.5h12M12 11v2M16 11v2M20 11v2" />
    </>
  ),
  coffee: (
    <>
      <path d="M4 5.5h24v7H4zM6 12.5v12M26 12.5v12M4 24.5h24v4H4z" />
      <path d="M10 12.5V16h4v-3.5M18 12.5V16h4v-3.5M10.5 20h3v2h-3zM18.5 20h3v2h-3zM8 9h.01M24 9h.01" />
    </>
  ),
  ice: (
    <>
      <path d="M5 3.5h22v24H5zM5 11.5h22M8.5 28v1.5M23.5 28v1.5" />
      <path d="M9 7.5h4M10 21.5h5v4h-5zM17 21.5h5v4h-5zM13.5 15.5h5v4h-5z" />
    </>
  ),
  blast: (
    <>
      <path d="M5 3.5h22v24H5zM5 9.5h22M8.5 28v1.5M23.5 28v1.5M23.5 13v5" />
      <path d="M8.5 6.5h5M14.5 13.5v10M10.2 16l8.6 5M18.8 16l-8.6 5" />
    </>
  ),
  coldroom: (
    <>
      <path d="M3 4.5h26v23H3zM8.5 27.5v-18h15v18" />
      <path d="M20 16.5v5M20 19h-4M5.5 9.5v3M5.5 19.5v3M12 13h4" />
    </>
  ),
  fridge: (
    <>
      <path d="M8 3.5h16v24H8zM8 13.5h16M10.5 28v1.5M21.5 28v1.5" />
      <path d="M11.5 7v3.5M11.5 17v5" />
    </>
  ),
  counter: (
    <>
      <path d="M3 10.5h26v3H3zM4.5 13.5h23v13h-23zM16 13.5v13M7.5 27v2M24.5 27v2" />
      <path d="M13 18v4M19 18v4" />
    </>
  ),
  display: (
    <>
      <path d="M5 21.5h22v6H5zM5 21.5l3-17h16l3 17M8.5 28v1.5M23.5 28v1.5" />
      <path d="M7.4 10h17.2M6.4 15.5h19.2M11 13v2.5M16 13v2.5M21 13v2.5" />
    </>
  ),
  chest: (
    <>
      <path d="M3 13.5h26v13H3zM4 9.5h24v4H4zM6.5 27v2M25.5 27v2" />
      <path d="M13.5 13.5v2h5v-2M7 22.5h3" />
    </>
  ),
  compressor: (
    <>
      <path d="M4 6.5h24v19H4zM7.5 25.5v3M24.5 25.5v3" />
      <circle cx="12.5" cy="16" r="5.5" />
      <path d="M12.5 10.5v11M7 16h11M22 11h3M22 14.5h3M22 18h3M22 21.5h3" />
    </>
  ),
  machine: (
    <>
      <path d="M5 5.5h22v22H5zM5 12.5h22M8.5 28v1.5M23.5 28v1.5" />
      <path d="M9 9h6M22 9h.01M10 17.5h12M10 22h7" />
    </>
  ),
};

const HOT = new Set<EquipmentKind>(["oven", "range", "fryer", "griddle", "pot", "coffee"]);
const COLD = new Set<EquipmentKind>(["ice", "blast", "coldroom", "fridge", "counter", "display", "chest", "compressor"]);

/** Teinte du dessin en sombre (2026-12-24) : chaud, froid, ou gris (lave-vaisselle, appareil inconnu). */
const tintOf = (kind: EquipmentKind) => (HOT.has(kind) ? "dark:text-hot" : COLD.has(kind) ? "dark:text-cold" : "");
/** Fond de la case, même teinte. */
const tileOf = (kind: EquipmentKind) => (HOT.has(kind) ? "dark:bg-hot/15" : COLD.has(kind) ? "dark:bg-cold/15" : "");

/** Le dessin seul, décoratif. `name` : type ou nom de l'appareil. */
export function EquipmentDrawing({ name, className }: { name?: string | null; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn("size-8 shrink-0", tintOf(equipmentKind(name)), className)}
    >
      {DRAWINGS[equipmentKind(name)]}
    </svg>
  );
}

/** Pictogramme dans sa case, en tête d'une ligne de liste. */
export function EquipmentIcon({ name, className }: { name?: string | null; className?: string }) {
  return (
    <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground", tileOf(equipmentKind(name)), className)}>
      <EquipmentDrawing name={name} />
    </span>
  );
}
