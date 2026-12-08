// Messages de validation des champs, en français et sans le nom technique du champ (le front les affiche sous le
// champ concerné). Les messages par défaut de class-validator (en anglais) sont traduits ; les messages écrits dans
// les DTO (déjà en français) perdent seulement leur préfixe « champ doit… » ou « champ : … ».

const number = (value: string) => value.replace('.', ',');

const DEFAULTS: [RegExp, (match: RegExpMatchArray) => string][] = [
  [
    /must be longer than or equal to (\d+) characters$/,
    (m) => `${m[1]} caractères au moins.`,
  ],
  [
    /must be shorter than or equal to (\d+) characters$/,
    (m) => `${m[1]} caractères au plus.`,
  ],
  [/must not be less than (\S+)$/, (m) => `${number(m[1])} au moins.`],
  [/must not be greater than (\S+)$/, (m) => `${number(m[1])} au plus.`],
  [/must be an integer number$/, () => 'Nombre entier attendu.'],
  [
    /must be a number conforming to the specified constraints$/,
    () => 'Nombre attendu.',
  ],
  [/must be a string$/, () => 'Texte attendu.'],
  [/must be a boolean value$/, () => 'Vrai ou faux attendu.'],
  [/must be a UUID$/, () => 'Identifiant invalide.'],
  [/must be an email$/, () => 'Adresse e-mail invalide.'],
  [/must be one of the following values: .*$/, () => 'Valeur non autorisée.'],
  [/must be a valid enum value$/, () => 'Valeur non autorisée.'],
  [/must match .* regular expression$/, () => 'Format invalide.'],
  [/must be an array$/, () => 'Liste attendue.'],
  [
    /must contain no more than (\d+) elements$/,
    (m) => `${m[1]} éléments au plus.`,
  ],
  [
    /must contain at least (\d+) elements$/,
    (m) => `${m[1]} éléments au moins.`,
  ],
  [/elements must be unique$/, () => 'Éléments en double.'],
  [/should not be empty$/, () => 'Obligatoire.'],
  [/must be a Date instance$/, () => 'Date invalide.'],
  [/must be an object$/, () => 'Objet attendu.'],
  [/must be a valid ISO 8601 date string$/, () => 'Date invalide.'],
  [/^property \S+ should not exist$/, () => 'Champ non accepté.'],
  [
    /^nested property \S+ must be either object or array$/,
    () => 'Objet ou liste attendu.',
  ],
];

const capitalize = (text: string) =>
  text.charAt(0).toUpperCase() + text.slice(1);
const sentence = (text: string) => (/[.!?]$/.test(text) ? text : `${text}.`);

/** Message d'une contrainte du champ `field`, prêt à afficher sous ce champ. */
export function frenchValidationMessage(
  field: string,
  message: string,
): string {
  for (const [pattern, render] of DEFAULTS) {
    const match = message.match(pattern);
    if (match) return render(match);
  }
  // Messages des DTO : « siret doit contenir 14 chiffres », « postal_code : 5 chiffres », « code invalide ».
  const prefix = new RegExp(
    `^${field.replace(/[^A-Za-z0-9_]/g, '')}(?: : | (?=doit |ne ))`,
  );
  return sentence(capitalize(message.replace(prefix, '')));
}
