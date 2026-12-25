/**
 * Numéros de téléphone déguisés (F22) : écrits en lettres, mal orthographiés, mêlés de chiffres (« zeros 6 cinquante
 * cinque 4 vingt dis… »). Le texte est découpé en nombres, lus comme on les dit en français, puis on cherche une
 * suite qui forme un numéro. Sans dépendance ni service externe : aucun message ne quitte l'API.
 */

/** Écritures admises, fautes courantes comprises (sans accent, en minuscules). */
const WORDS: Record<number, string> = {
  0: 'zero zeros zerro zerros zeo zro ziro o oh',
  1: 'un une hun',
  2: 'deux deu deus',
  3: 'trois troi troa trwa',
  4: 'quatre quatres quattre quatr katre katr quat',
  5: 'cinq cinque cinc cink sinq sink sinc',
  6: 'six sis siz cis sixe',
  7: 'sept cept setp septe',
  8: 'huit uit wit huite',
  9: 'neuf neuffe noeuf nef',
  10: 'dix dis diz dixe disse',
  11: 'onze onz',
  12: 'douze douz douse',
  13: 'treize treiz treise',
  14: 'quatorze quatorz katorze',
  15: 'quinze quinz kinze',
  16: 'seize seiz seise',
  20: 'vingt vingts vint vin vins ving',
  30: 'trente trent trante',
  40: 'quarante carante karante quarente',
  50: 'cinquante cinquente sinquante cincante cinkante',
  60: 'soixante soissante soixente swasante',
  70: 'septante',
  80: 'huitante octante',
  90: 'nonante',
};
const VALUES = new Map(
  Object.entries(WORDS).flatMap(([value, words]) =>
    words.split(' ').map((word) => [word, Number(value)] as const),
  ),
);
/** Mots assez longs pour tolérer une faute de plus sans se confondre avec un autre mot. */
const LONG_WORDS = [...VALUES.keys()].filter((word) => word.length >= 6);
/** Mots qu'on glisse entre deux nombres sans rompre la suite. */
const FILLERS = new Set(
  'et puis ensuite apres point points tiret tirets espace virgule slash euh'.split(
    ' ',
  ),
);
/** Contexte d'appel : seul cas où neuf chiffres sans le zéro du début sont lus comme un numéro. */
const CALL_CONTEXT =
  /\b(?:appel\w*|rappel\w*|tel|telephon\w*|portable|joindre|joignable|sms|texto\w*)\b/;

type NumberToken = {
  value: number;
  /** Écrit en chiffres : ses chiffres tels quels ; en lettres : ceux du nombre. */
  digits: string;
  word: boolean;
};

/** Minuscules, sans accent, sans caractère invisible ; chiffres décorés (①, ０, 0️⃣) ramenés aux chiffres. */
export function plain(text: string): string {
  return text
    .normalize('NFKD')
    .replace(/[\p{M}\p{Cf}]/gu, '')
    .toLowerCase();
}

/** Une lettre ajoutée, oubliée ou changée au plus. */
function nearlyEqual(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let start = 0;
  while (start < a.length && a[start] === b[start]) start += 1;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA -= 1;
    endB -= 1;
  }
  return endA - start <= 1 && endB - start <= 1;
}

/** Nombres d'un mot : un seul, ou plusieurs collés (« zerosix », « vingtdeux ») ; `null` : ce n'en est pas un. */
function numbersIn(word: string): number[] | null {
  const known = VALUES.get(word);
  if (known !== undefined) return [known];
  if (word.length >= 6) {
    const near = LONG_WORDS.find((candidate) => nearlyEqual(word, candidate));
    if (near) return [VALUES.get(near) as number];
  }
  if (word.length > 120) return null;
  // Découpage complet en mots connus, du plus long au plus court
  const splits: (number[] | null)[] = [[]];
  for (let end = 1; end <= word.length; end += 1) {
    splits[end] = null;
    for (let start = Math.max(0, end - 9); start < end; start += 1) {
      const before = splits[start];
      const value = VALUES.get(word.slice(start, end));
      if (before && value !== undefined) {
        splits[end] = [...before, value];
        break;
      }
    }
  }
  return splits[word.length];
}

/** Suites de nombres du texte ; tout autre mot, une unité (€, %) ou une date les interrompt. */
function runsOf(text: string): NumberToken[][] {
  const runs: NumberToken[][] = [[]];
  for (const [token] of text.matchAll(/\d+|[a-z]+|[€$%=|]/g)) {
    const run = runs[runs.length - 1];
    if (/^\d/.test(token)) {
      run.push({ value: Number(token), digits: token, word: false });
      continue;
    }
    if (FILLERS.has(token)) continue;
    const numbers = numbersIn(token);
    if (numbers)
      for (const value of numbers)
        run.push({ value, digits: String(value), word: true });
    else if (run.length) runs.push([]);
  }
  return runs;
}

/**
 * Lectures possibles à partir de `tokens[at]`, comme on dit les nombres en français : « soixante dix huit » vaut 78,
 * mais aussi 60 18 ou 70 8. Deux nombres écrits en chiffres ne se combinent jamais.
 */
function readings(tokens: NumberToken[], at: number): [string, number][] {
  const [a, b, c] = tokens.slice(at, at + 3);
  const found: [string, number][] = [[a.digits, 1]];
  if (!b || !(a.word || b.word)) return found;
  const unit = (token: NumberToken) => token.value >= 1 && token.value <= 9;
  const teen = (token: NumberToken) => token.value >= 10 && token.value <= 19;
  const tens = a.value >= 20 && a.value <= 90 && a.value % 10 === 0;
  if (tens && unit(b)) found.push([String(a.value + b.value), 2]);
  if (a.value === 10 && b.value >= 7 && unit(b))
    found.push([String(10 + b.value), 2]);
  if (a.value === 60 && teen(b)) {
    found.push([String(60 + b.value), 2]);
    if (b.value === 10 && c && c.value >= 7 && unit(c))
      found.push([String(70 + c.value), 3]);
  }
  if (a.value === 4 && b.value === 20) {
    found.push(['80', 2]);
    if (c && (unit(c) || teen(c))) {
      found.push([String(80 + c.value), 3]);
      const d = tokens[at + 3];
      if (c.value === 10 && d && d.value >= 7 && unit(d))
        found.push([String(90 + d.value), 4]);
    }
  }
  return found;
}

/** Numéro français, avec le zéro ou l'indicatif ; `short` : sans le zéro, mobile seulement. */
const isPhone = (digits: string, short: boolean) =>
  /^(?:0|(?:00)?33(?:0)?)[1-9]\d{8}$/.test(digits) ||
  (short && /^[67]\d{8}$/.test(digits));

function holdsPhone(tokens: NumberToken[], short: boolean): boolean {
  for (let start = 0; start < tokens.length; start += 1) {
    // Chaque état : chiffres lus jusqu'ici ; plusieurs lectures peuvent se rejoindre
    const states = new Map<number, Set<string>>([[start, new Set([''])]]);
    for (let at = start; at < tokens.length; at += 1) {
      const current = states.get(at);
      if (!current) continue;
      for (const [digits, used] of readings(tokens, at))
        for (const before of current) {
          const read = before + digits;
          if (read.length > 14) continue;
          const end = at + used;
          const words = tokens.slice(start, end).some((token) => token.word);
          // Tout en chiffres : la suite entière doit être le numéro, sinon c'est une référence
          const whole = start === 0 && end === tokens.length;
          if ((words || whole) && isPhone(read, short)) return true;
          const next = states.get(end) ?? new Set<string>();
          states.set(end, next.add(read));
        }
    }
  }
  return false;
}

const VALID_DATE =
  /\b(?:0?[1-9]|[12]\d|3[01])([/.-])(?:0?[1-9]|1[0-2])\1(?:20[2-3]\d)\b|\b20[2-3]\d-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?!\d)/g;

/** Dates retirées : « 05/12/2026 14h » a dix chiffres, comme un numéro. */
export const withoutDates = (text: string) => text.replace(VALID_DATE, ' le ');

/** Un numéro de téléphone français est écrit dans ce texte, en lettres, en chiffres ou les deux. */
export function spellsPhone(text: string): boolean {
  const clean = withoutDates(plain(text))
    // Heure (« 08:30 ») et nombre à virgule (« 2,5 ») isolés
    .replace(/(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?!\d|:\d)/g, ' heure ')
    .replace(/(?<![\d,])\d+,\d+(?!\d|,\d)/g, ' decimal ')
    // Liste qui part de zéro (« 0, 5, 10, 15 »)
    .replace(/(?<!\d)0(?=,\s*\d)/g, ' liste ');
  const context = CALL_CONTEXT.test(clean);
  return runsOf(clean).some((run) =>
    holdsPhone(
      run,
      // « 612345678 » d'un bloc est plutôt une référence
      context && run.every((token) => token.digits.length <= 2),
    ),
  );
}
