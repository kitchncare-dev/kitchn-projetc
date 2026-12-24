// Apparence unique de tout ce qui se remplit (champ, liste déroulante, date, zone de texte) : rectangle de 52 px,
// contour net, qui passe à l'encre et double d'épaisseur quand on y est. À utiliser plutôt que des classes recopiées.

const base =
  "w-full min-w-0 rounded-md border border-input bg-background text-base text-foreground transition-[border-color,box-shadow] duration-100 placeholder:text-muted-foreground hover:border-foreground focus:border-foreground focus:ring-1 focus:ring-foreground focus:outline-none aria-invalid:border-destructive aria-invalid:focus:ring-destructive data-invalid:border-destructive data-invalid:focus:ring-destructive disabled:cursor-not-allowed disabled:border-border disabled:bg-muted disabled:text-muted-foreground";

/** Champ d'une ligne. */
export const controlClass = `block h-13 px-4 ${base}`;

/** Champ court dans une ligne d'outils ou un tableau (heure, quantité, date). */
export const compactControlClass = `h-11 px-3 ${base}`;

/** Texte sur plusieurs lignes. */
export const textAreaClass = `block min-h-32 px-4 py-3 ${base}`;

/** Case à cocher et bouton radio natifs. */
export const toggleClass = "size-5.5 shrink-0 cursor-pointer accent-foreground";
