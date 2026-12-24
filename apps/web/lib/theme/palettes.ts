// Teintes proposées (docs/web/identite-visuelle.md, section 3) : un émail pour le fronton, une couleur pour la touche.
// La teinte du site est choisie dans la console (Apparence) et enregistrée par l'API pour tous les visiteurs ;
// l'attribut `data-palette` de <html> applique les variables de globals.css (Cuivre : aucun attribut). Les identifiants
// sont ceux de l'API : « encre » est la teinte Pétrole.

export type PaletteId = "cuivre" | "encre" | "inox";

export type Palette = {
  id: PaletteId;
  name: string;
  description: string;
  /** Aperçu : émail, touche, arête de la touche (valeurs de globals.css, pour l'échantillon seulement). */
  swatches: [enamel: string, key: string, edge: string];
};

export const PALETTES: Palette[] = [
  {
    id: "encre",
    name: "Pétrole",
    description: "Émail pétrole, touche jaune gaz. La teinte de référence.",
    swatches: ["#0f3438", "#ffc21f", "#d99a00"],
  },
  {
    id: "cuivre",
    name: "Cuivre",
    description: "Émail brun, touche cuivre poli.",
    swatches: ["#3a1d15", "#ff9c5e", "#d86c2a"],
  },
  {
    id: "inox",
    name: "Inox",
    description: "Émail bleu acier, touche bleu froid.",
    swatches: ["#1c2a36", "#8fd4f2", "#4c9fc4"],
  },
];

export const DEFAULT_PALETTE: PaletteId = "cuivre";

export const isPaletteId = (value: unknown): value is PaletteId =>
  PALETTES.some((palette) => palette.id === value);
