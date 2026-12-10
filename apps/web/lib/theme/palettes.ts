// Palettes proposées (kitchn-design, section 1) : une seule couleur d'accent chacune, papier et encre autour.
// La palette du site est choisie dans la console (Apparence) et enregistrée par l'API pour tous les visiteurs ;
// l'attribut `data-palette` de <html> applique les variables de globals.css (Cuivre : aucun attribut).

export type PaletteId = "cuivre" | "encre" | "inox";

export type Palette = {
  id: PaletteId;
  name: string;
  description: string;
  /** Aperçu : fond, texte, accent (valeurs de globals.css, pour l'échantillon seulement). */
  swatches: [string, string, string];
};

export const PALETTES: Palette[] = [
  {
    id: "cuivre",
    name: "Cuivre",
    description: "Papier chaud et cuivre des casseroles.",
    swatches: ["#f7f5f1", "#1c1a17", "#b4532a"],
  },
  {
    id: "encre",
    name: "Encre",
    description: "Noir et papier, sans couleur : l'action principale en encre, comme un bon imprimé.",
    swatches: ["#f7f5f1", "#1c1a17", "#1c1a17"],
  },
  {
    id: "inox",
    name: "Inox",
    description: "Gris acier et bleu froid, la teinte des plans de travail et des chambres froides.",
    swatches: ["#f5f6f7", "#15191d", "#2e5a78"],
  },
];

export const DEFAULT_PALETTE: PaletteId = "cuivre";

export const isPaletteId = (value: unknown): value is PaletteId =>
  PALETTES.some((palette) => palette.id === value);
