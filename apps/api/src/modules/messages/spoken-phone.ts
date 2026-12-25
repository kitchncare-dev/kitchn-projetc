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

/** Unités : « 34 euros », « vingt minutes » ne sont pas un morceau de numéro. */
const UNIT =
  /^(?:[€$%=]|euros?|centimes?|h|heures?|min|minutes?|secondes?|jours?|semaines?|mois|ans?|mm|cm|m|metres?|km|kg|g|grammes?|l|litres?|v|volts?|w|kw|watts?|amperes?|bars?|degres?|fois|pieces?|joints?|vis|unites?)$/;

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
  return scan(text).runs;
}

/** Suites de nombres, sans ceux qui portent une unité si `units` ; `others` : nombre d'autres mots. */
function scan(
  text: string,
  units = false,
): { runs: NumberToken[][]; others: number } {
  let others = 0;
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
    else {
      others += 1;
      if (units && UNIT.test(token)) run.pop();
      if (run.length) runs.push([]);
    }
  }
  return { runs: runs.filter((run) => run.length), others };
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

/** Texte prêt à être découpé : sans date, heure (« 08:30 »), nombre à virgule ni liste qui part de zéro. */
const prepared = (text: string) =>
  withoutDates(plain(text))
    .replace(/(?<![\d:])(?:[01]?\d|2[0-3]):[0-5]\d(?!\d|:\d)/g, ' heure ')
    .replace(/(?<![\d,])\d+,\d+(?!\d|,\d)/g, ' decimal ')
    .replace(/(?<!\d)0(?=,\s*\d)/g, ' liste ');

/** Un numéro de téléphone français est écrit dans ce texte, en lettres, en chiffres ou les deux. */
export function spellsPhone(text: string): boolean {
  const clean = prepared(text);
  const context = CALL_CONTEXT.test(clean);
  return runsOf(clean).some((run) =>
    holdsPhone(
      run,
      // « 612345678 » d'un bloc est plutôt une référence
      context && run.every((token) => token.digits.length <= 2),
    ),
  );
}

// ---------------------------------------------------------------------------
// Numéro découpé en plusieurs messages
// ---------------------------------------------------------------------------

const PHONE_DIGITS = 10;
/** Début d'un numéro français, incomplet. */
const isPhoneStart = (digits: string) => /^0(?:[1-9]\d{0,7})?$/.test(digits);

/** Morceaux de numéro d'un message : suites d'au moins deux chiffres, ou un chiffre seul sans autre mot. */
function fragmentsOf(text: string): NumberToken[][] {
  const clean = prepared(text)
    .replace(
      /(?:\+|\b00|\bplus\s+)\s*(?:33|trente[\s-]*trois)\s*(?:\(0\))?/g,
      ' 0 ',
    )
    // « le 05/12 » : une date sans année
    .replace(/\b(?:le|du|au)\s+\d{1,2}\/\d{1,2}\b/g, ' date ')
    // Chiffres collés à des lettres (« E06 », « 14h30 », « 4A-221 ») : une référence ou une heure
    .replace(/\b(?=\w*\d)(?=\w*[a-z])\w+(?:-\w+)*/g, (word) =>
      (word.match(/[a-z]+/g) ?? []).every((part) => numbersIn(part))
        ? word
        : ' reference ',
    );
  const { runs, others } = scan(clean, true);
  return runs.filter(
    (run) =>
      run.reduce((total, token) => total + token.digits.length, 0) >= 2 ||
      (others === 0 && runs.length === 1),
  );
}

/** Ce message contient des nombres qui pourraient commencer ou poursuivre un numéro. */
export const hasPhoneFragment = (text: string) => fragmentsOf(text).length > 0;

/** Lectures de `run` à partir de `from`, ajoutées à `before` : numéro complet atteint, et suites lues en entier. */
function extend(
  before: string,
  run: NumberToken[],
  from = 0,
): { complete: boolean; whole: string[] } {
  const states = new Map<number, Set<string>>([[from, new Set([before])]]);
  let complete = false;
  for (let at = from; at < run.length; at += 1)
    for (const read of states.get(at) ?? [])
      for (const [digits, used] of readings(run, at)) {
        const next = read + digits;
        if (next.length > PHONE_DIGITS) continue;
        if (isPhone(next, false)) complete = true;
        const reached = states.get(at + used) ?? new Set<string>();
        states.set(at + used, reached.add(next));
      }
  return { complete, whole: [...(states.get(run.length) ?? [])] };
}

export type SplitPhone = {
  status: 'partial' | 'complete' | null;
  /** Numéro complet : rangs, dans `previous`, des messages qui en portent un morceau. */
  parts: number[];
};

/**
 * Suite de messages d'une même personne, du plus ancien au plus récent : `complete` si `text` achève un numéro
 * commencé avant lui, `partial` s'il le poursuit (à mettre en attente), `null` sinon. Le premier morceau ne se
 * distingue pas d'un nombre ordinaire : il n'est jamais retenu. Les messages sans rapport, entre deux, sont ignorés.
 */
export function splitPhone(previous: string[], text: string): SplitPhone {
  /** Chiffres déjà réunis → rangs des messages qui les portent. */
  const starts = new Map<string, Set<number>>();
  const keep = (digits: string, parts: Iterable<number>) => {
    if (!isPhoneStart(digits)) return false;
    const known = starts.get(digits) ?? new Set<number>();
    for (const part of parts) known.add(part);
    starts.set(digits, known);
    return true;
  };
  previous.forEach((message, rank) => {
    for (const run of fragmentsOf(message)) {
      for (const [start, parts] of [...starts])
        for (const next of extend(start, run).whole)
          keep(next, [...parts, rank]);
      for (let from = 0; from < run.length; from += 1)
        for (const start of extend('', run, from).whole) keep(start, [rank]);
    }
  });
  let partial = false;
  for (const run of fragmentsOf(text))
    for (const [start, parts] of [...starts]) {
      const { complete, whole } = extend(start, run);
      if (complete)
        return { status: 'complete', parts: [...parts].sort((a, b) => a - b) };
      for (const next of whole) partial = keep(next, parts) || partial;
    }
  return { status: partial ? 'partial' : null, parts: [] };
}
