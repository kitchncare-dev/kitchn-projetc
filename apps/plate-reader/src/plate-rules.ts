/** Champs d'un équipement trouvés dans le texte d'une plaque ; null : absent ou douteux. */
export interface PlateFields {
  model: string | null;
  serial_number: string | null;
  power_kw: number | null;
}

/** Un libellé n'est reconnu qu'entier : « SN » oui, « SNACK » non. */
const label = (names: string) => new RegExp(`(?<![\\p{L}\\p{N}])(?:${names})(?![\\p{L}\\p{N}])`, 'giu');
const NUMBER = String.raw`(?:n[°ºo.]{0,2}|nr\.?|no\.?|n[uú]m(?:ber|[ée]ro|mer|ero)?\.?|#)`;

export const SERIAL = label(
  [
    String.raw`s\s?\/\s?n[°º.]?`,
    String.raw`s\.\s?n\.?`,
    // « SN-T », « SN-ST » : classes climatiques des appareils de froid
    String.raw`sn(?!-s?[tn](?!\p{L}))`,
    String.raw`ser(?:ial|ien|ie|\.)?[\s.-]*${NUMBER}`,
    'serial',
    String.raw`${NUMBER}\s*(?:de\s+|di\s+)?s[ée]rie`,
    String.raw`fab(?:r|rik)?[\s.-]*(?:nr|nummer)\.?`,
    'matricule',
    'matricola',
  ].join('|'),
);
/** « Nr. » seul (fours allemands) : seulement faute de libellé plus clair. */
export const WEAK_SERIAL = label(String.raw`nr\.?`);
export const MODEL = label(String.raw`mod(?:[èe]le|ello|ell|elo|el|\.)?(?:\s*\/\s*type?)?(?:\s*${NUMBER})?`);
export const WEAK_MODEL = label('type|typ|tipo');
/** Autres libellés : ils arrêtent une valeur, et ne sont jamais pris pour elle. */
const OTHER = label(
  String.raw`pnc|art\.?|ref\.?|r[ée]f[ée]rence|code|item|puissance|power|leistung|potenza|potencia|tension|voltage|volt|ann[ée]e|year|baujahr|anno|date|gaz|gas|gewicht|poids|weight|refrigerant|made|ce`,
);
const ALL = [SERIAL, WEAK_SERIAL, MODEL, WEAK_MODEL, OTHER];

/** Grandeurs et repères qui suivent souvent une valeur : tension, puissance, indice de protection, date… */
const UNIT =
  /^(?:\d[\d.,/~-]*(?:v|hz|a|w|kw|kg|g|l|bar|mbar|kpa|mpa|ph|n|°c|m3\/h)[\w~/+-]*|ip\s?x?\d\w*|\d(?:\/\d)?n?~|\d{1,2}[/.]\d{1,2}[/.]\d{2,4})$/iu;
/** « Type G20 », « Type R290 » : gaz et fluides, pas des modèles. */
const NOT_A_MODEL = /^(?:g\d{2}(?:[.,]\d)?|r-?\d{3,4}[a-z]?|[bc]\d{2}|i{1,3})$/iu;

const hasDigit = (text: string) => /\d/u.test(text);

/** Position du premier libellé trouvé, quel qu'il soit. */
function nextLabel(text: string): number {
  return Math.min(text.length, ...ALL.map((regex) => [...text.matchAll(regex)][0]?.index ?? text.length));
}

/** Morceaux d'une valeur, jusqu'au libellé suivant, à un grand espace ou à une grandeur. */
function tokens(text: string): string[] {
  const start = text.replace(/^[\s:.=#|-]+/u, '');
  const own = start.slice(0, nextLabel(start)).split(/\s{2,}|[|;]/u)[0] ?? '';
  const words = own.split(/\s+/u).filter(Boolean);
  const end = words.findIndex((word) => UNIT.test(word));
  return (end < 0 ? words : words.slice(0, end)).map((word) => word.replace(/^[,:]+|[,:]+$/gu, '')).filter(Boolean);
}

function serialValue(text: string): string | null {
  const words = tokens(text);
  // « 7241 0023 » : les groupes qui portent des chiffres vont ensemble
  const end = words.findIndex((word) => !/^[\p{Lu}\d][\p{Lu}\d./-]*$/u.test(word) || (!hasDigit(word) && word.length > 4));
  const value = (end < 0 ? words : words.slice(0, end)).join(' ');
  return value.length >= 4 && value.length <= 100 && hasDigit(value) ? value : null;
}

function modelValue(text: string, weak: boolean): string | null {
  const words = tokens(text).slice(0, 5);
  const value = words.join(' ');
  if (!/^[\p{Lu}\d]/u.test(value) || value.length < 2 || value.length > 100) return null;
  if (weak && (NOT_A_MODEL.test(value) || !hasDigit(value))) return null;
  return value;
}

/** Ligne faite d'un libellé, sans valeur. */
function isLabel(line = ''): boolean {
  return ALL.some((regex) => [...line.matchAll(regex)].some((m) => line.replace(m[0], '').replace(/[\s:.=#|-]/gu, '') === ''));
}

/** Valeurs placées après un libellé, sur sa ligne ou seules sur la suivante. */
function valuesAfter(lines: string[], regex: RegExp, read: (text: string) => string | null): Set<string> {
  const found = new Set<string>();
  lines.forEach((line, index) => {
    for (const match of line.matchAll(regex)) {
      const rest = line.slice(match.index + match[0].length);
      const empty = /^[\s:.=#|-]*$/u.test(rest);
      const next = lines[index + 1] ?? '';
      // Deux libellés de suite, puis les valeurs : rien ne dit laquelle est à qui
      const alone = line.slice(0, match.index).trim() === '' && !isLabel(lines[index - 1]) && nextLabel(next) > 0;
      const value = empty ? (alone ? read(next) : null) : read(rest);
      if (value) found.add(value);
    }
  });
  return found;
}

/** Une valeur n'est retenue que si elle est seule de son espèce. */
function single<T>(...candidates: Set<T>[]): T | null {
  for (const values of candidates) {
    if (values.size > 1) return null;
    for (const value of values) return value;
  }
  return null;
}

/** Puissance de tout l'appareil, puis puissance sans autre précision : « Dégivrage 210 W » n'est ni l'une ni l'autre. */
const TOTAL_POWER = /gesamt(?:anschluss|leistung)|puissance\s+totale|total\s+(?:power|input|load)|potenza\s+totale|potencia\s+total/iu;
const MAIN_POWER =
  /(?:puissance|power(?:\s+input)?|leistung|nennleistung|anschlusswert|potenza|potencia)(?:\s+(?:nominale?|absorb[ée]e|assorbita|max\.?|rated))?[\s:.=]*(?=\d)|rated\s+(?:power|input)|nennw[äa]rmebelastung|d[ée]bit\s+calorifique/iu;

/** Puissances de la plaque, en kW ; « 9.000 W » vaut neuf mille watts. */
function powers(lines: string[], only = /(?:)/u): Set<number> {
  const found = new Set<number>();
  for (const line of lines.filter((text) => only.test(text)))
    for (const match of line.matchAll(/(?<![\p{L}\d.,])(\d[\d.,]*)\s?(kw|w)(?![\p{L}\d/])/giu)) {
      const [, digits = '', unit = ''] = match;
      const watts = unit.toLowerCase() === 'w';
      const plain = watts ? digits.replace(/[.,](?=\d{3}(?:\D|$))/gu, '') : digits;
      const value = Number(plain.replace(',', '.')) / (watts ? 1000 : 1);
      if (value > 0 && value <= 1000) found.add(Math.round(value * 1000) / 1000);
    }
  return found;
}

/**
 * Range le texte d'une plaque en champs (ADR 0030). Ne propose que ce qui est écrit ; deux valeurs différentes pour
 * un même champ le laissent vide.
 */
export function readFields(lines: string[]): PlateFields {
  const serial = single(valuesAfter(lines, SERIAL, serialValue), valuesAfter(lines, WEAK_SERIAL, serialValue));
  const model = single(
    valuesAfter(lines, MODEL, (text) => modelValue(text, false)),
    valuesAfter(lines, WEAK_MODEL, (text) => modelValue(text, true)),
  );
  return { model, serial_number: serial, power_kw: single(powers(lines, TOTAL_POWER), powers(lines, MAIN_POWER), powers(lines)) };
}
