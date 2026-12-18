// Casse des prénoms et noms (décision du propriétaire du 2026-12-18, audit mobile : « Bonjour, NAHEL ») :
// un nom saisi tout en capitales ou tout en minuscules reçoit une majuscule initiale à chaque partie
// (« NAHEL » → « Nahel », « jean-pierre » → « Jean-Pierre », « o'neil » → « O'Neil »). Un nom à casse mixte
// est gardé tel quel : la personne l'a écrit volontairement (« McDonald », « de La Fontaine »).
// Les espaces sont retirés autour et réduits à un seul entre les mots.

const LOCALE = 'fr-FR';

function capitalize(part: string): string {
  if (!part) return part;
  const [first, ...rest] = Array.from(part);
  return first.toLocaleUpperCase(LOCALE) + rest.join('').toLocaleLowerCase(LOCALE);
}

export function normalizePersonName(value: string): string {
  const name = value.trim().replace(/\s+/g, ' ');
  const hasLower = /\p{Ll}/u.test(name);
  const hasUpper = /\p{Lu}/u.test(name);
  if (hasLower && hasUpper) return name;
  // Les séparateurs (espace, trait d'union, apostrophes droite et typographique) sont gardés dans le découpage.
  return name
    .split(/([ \-'’])/)
    .map((part) => (/^[ \-'’]$/.test(part) ? part : capitalize(part)))
    .join('');
}
