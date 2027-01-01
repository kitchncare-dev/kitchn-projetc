import { MODEL, SERIAL, WEAK_MODEL, WEAK_SERIAL } from './plate-rules.js';

/** Autre information écrite sur la plaque, telle qu'elle sera proposée. */
export interface PlateDetail {
  label: string;
  value: string;
}

const MAX_DETAILS = 30;

/** Libellés courants des plaques (français, anglais, allemand, italien, espagnol) → libellé affiché. */
const LABELS: [RegExp, string][] = [
  [/^(?:tension|voltage|volts?|spannung|nennspannung|tensione|tensi[oó]n)$/, 'Tension'],
  [/^(?:fr[ée]quence|frequency|frequenz|frequenza|frecuencia)$/, 'Fréquence'],
  [/^(?:intensit[ée]|courant|current|amps?|strom|nennstrom|corrente|corriente)$/, 'Intensité'],
  [/^(?:fusibles?|protection|calibre|fuse|absicherung|sicherung|fusibile)$/, 'Protection électrique'],
  [/^(?:puissance|power|leistung|potenza|potencia|rated (?:power|input)|power input)$/, 'Puissance'],
  [/^(?:puissance totale|total power|gesamtanschluss|gesamtleistung|potenza totale)$/, 'Puissance totale'],
  [/^(?:d[ée]givrage|defrost|abtauung|sbrinamento)$/, 'Dégivrage'],
  [/^(?:fluide(?: frigorig[èe]ne)?|r[ée]frig[ée]rant|refrigerant|k[äa]ltemittel|refrigerante|gaz r[ée]frig[ée]rant)$/, 'Fluide frigorigène'],
  [/^(?:charge(?: de fluide)?|refrigerant charge|f[üu]llmenge|carica)$/, 'Charge de fluide'],
  [/^(?:gaz|gas|type de gaz|gas type|gasart)$/, 'Gaz'],
  [/^(?:cat|cat[ée]gorie|category|kategorie|categoria)$/, 'Catégorie de gaz'],
  [/^(?:d[ée]bit calorifique(?: qn)?|nennw[äa]rmebelastung|heat input|qn)$/, 'Débit calorifique'],
  [/^(?:ann[ée]e(?: de (?:fabrication|construction))?|baujahr|year(?: of manufacture)?|anno|a[ñn]o|mfg(?: date)?|date(?: de fabrication)?|manufactur(?:ed|ing date))$/, 'Année de fabrication'],
  [/^(?:poids(?: net)?|masse|weight|net weight|gewicht|peso)$/, 'Poids'],
  [/^(?:volume(?: utile| net)?|contenance|capacit[ée]|capacity|net volume|nutzinhalt|inhalt|capacit[àa])$/, 'Capacité'],
  [/^(?:pression(?: d['’ ]?eau)?|water pressure|wasserdruck|pressione acqua)$/, 'Pression d’eau'],
  [/^(?:classe climatique|climate class|klimaklasse|classe climatica)$/, 'Classe climatique'],
  [/^(?:temp[ée]ratures?|temperature|temperatur|temperatura|temp|t)$/, 'Température'],
  [/^(?:max|t max|temp max|temp[ée]rature max(?:imale)?)$/, 'Température max.'],
  [/^(?:min|t min|temp min|temp[ée]rature min(?:imale)?)$/, 'Température min.'],
  [/^(?:classe(?: de protection)?|protection class|schutzklasse)$/, 'Classe électrique'],
  [/^(?:ip|indice de protection|schutzart)$/, 'Indice de protection'],
  [/^(?:pnc|art|article|art no|art nr|artikel|item|item no|code|code produit|r[ée]f|r[ée]f[ée]rence|part no|p\/n)$/, 'Code produit'],
  [/^(?:service|service no|service nr|n° de service)$/, 'Numéro de service'],
  [/^(?:pin|ce pin)$/, 'Numéro PIN'],
  [/^(?:made in|fabriqu[ée] en|hergestellt in|prodotto in)$/, 'Fabriqué en'],
];
/** Libellés dont la valeur n'est pas forcément un nombre. */
const TEXT_LABELS = new Set([
  'Classe climatique', 'Catégorie de gaz', 'Classe électrique', 'Code produit', 'Numéro de service', 'Numéro PIN', 'Fabriqué en', 'Année de fabrication',
]);

const NUMBER = String.raw`[-+]?\d+(?:[.,]\d+)*`;
const RANGE = String.raw`(?<![\p{L}\d.,/-])${NUMBER}(?:\s?(?:-|–|/|\.{2,3}|à|to|bis)\s?${NUMBER})?`;
const quantity = (unit: string) => new RegExp(String.raw`${RANGE}\s?(?:${unit})(?![\p{L}\d])`, 'giu');

/**
 * Ce qui se reconnaît à sa forme. `label` : nom donné faute de libellé connu ; `named` : le libellé écrit sur la plaque,
 * même inconnu, dit ce que la valeur mesure (« Boiler 5,7 kW »).
 */
const KINDS: { pattern: RegExp; label: string | null; named: boolean }[] = [
  {
    pattern: /(?<![\p{L}\d])R-?(?:12|22|23|32|134a|152a|290|404A|407[ACF]|410A|422[AD]|448A|449A|450A|452[AB]|454[ABC]|455A|502|507A?|513A|600a?|717|744|1234(?:yf|ze)|1270)(?![\p{L}\d])/giu,
    label: 'Fluide frigorigène',
    named: false,
  },
  { pattern: /(?<![\p{L}\d])G(?:20|25|25[.,][13]|27|30|31)(?![\p{L}\d])(?:\s?[:=/-]?\s?\d+(?:[.,]\d+)?\s?mbar)?/giu, label: 'Gaz', named: false },
  { pattern: /(?<![\p{L}\d])IP\s?[X\d][X\d]?[A-DK]?(?![\p{L}\d])/giu, label: 'Indice de protection', named: false },
  { pattern: /(?<![\p{L}\d])(?:[13]\s?\/?\s?N?(?:\s?\/?\s?PE)?\s?(?:~|AC(?!\p{L}))|TRI\s?\+\s?N|TRI(?:PHAS[ÉE])?|MONO(?:PHAS[ÉE])?)(?![\p{L}\d])/giu, label: 'Phases', named: false },
  { pattern: quantity('V'), label: 'Tension', named: false },
  { pattern: quantity('Hz'), label: 'Fréquence', named: false },
  { pattern: quantity('A'), label: 'Intensité', named: false },
  { pattern: quantity('kW|W'), label: 'Puissance', named: true },
  { pattern: quantity('°\\s?C'), label: 'Température', named: true },
  { pattern: quantity('kg|g'), label: null, named: true },
  { pattern: quantity('L|litres?|m3\\/h|m³\\/h|kg\\/h|g\\/h|L\\/h|mbar|bar|kPa|MPa|dB(?:\\(?A\\)?)?|mm|cm|rpm|tr\\/min|kWh(?:\\/24\\s?h)?'), label: null, named: true },
];

/** Coordonnées du fabricant : sans intérêt sur une fiche. */
const CONTACT = /^(?:t[ée]l(?:[ée]phone)?|phone|fax|e-?mail|mail|web|www|https?|site|siret?|tva|vat)\b/iu;

const plain = (text: string) => text.toLocaleLowerCase('fr').replace(/[.:]+(?=\s|$)/gu, '').replace(/[\s-]+/gu, ' ').trim();

function knownLabel(text: string): string | null {
  // « Nutzinhalt / Volume utile » : plusieurs langues pour une même chose ; « Service-Nr. » : sans son « Nr. »
  for (const part of [text, ...text.split('/').toReversed()]) {
    const name = plain(part);
    const found = LABELS.find(([pattern]) => pattern.test(name) || pattern.test(name.replace(/ (?:n[ro°]?|no|number|nummer)$/u, '')));
    if (found) return found[1];
  }
  return null;
}

const startsWith = (text: string, patterns: RegExp[]) =>
  patterns.some((pattern) => [...text.matchAll(pattern)].some((match) => text.slice(0, match.index).trim() === ''));

/** Coupe « Libellé : valeur » ou « Libellé 12 kW » ; sans libellé lisible, tout est valeur. */
function split(text: string): { label: string; rest: string; colon: boolean } {
  const colon = /^([\p{L}][\p{L}\d\s.'’°()/-]{1,50}?)\s*[:=]\s*(\S.*)$/u.exec(text);
  if (colon) return { label: colon[1] ?? '', rest: colon[2] ?? '', colon: true };
  // Libellé connu, le plus long possible : « Made in Austria », « CAT II2E+3+ »
  const words = text.split(/\s+/u);
  for (let n = Math.min(4, words.length - 1); n > 0; n--) {
    const label = words.slice(0, n).join(' ');
    if (knownLabel(label)) return { label, rest: words.slice(n).join(' '), colon: false };
  }
  const number = /^([\p{L}][\p{L}\s.'’/-]{1,40}?)[\s.]+(?=[-+]?\d)(.+)$/u.exec(text);
  return number ? { label: number[1] ?? '', rest: number[2] ?? '', colon: false } : { label: '', rest: text, colon: false };
}

/** Grandeurs d'un texte, dans l'ordre où elles sont écrites ; un même morceau n'est pris qu'une fois. */
function quantities(text: string): { value: string; label: string | null; named: boolean; index: number }[] {
  const found: { value: string; label: string | null; named: boolean; index: number }[] = [];
  let left = text;
  for (const { pattern, label, named } of KINDS)
    for (const match of left.matchAll(pattern)) {
      found.push({ value: match[0].trim(), label, named, index: match.index });
      left = left.slice(0, match.index) + ' '.repeat(match[0].length) + left.slice(match.index + match[0].length);
    }
  return found.toSorted((a, b) => a.index - b.index);
}

/**
 * Le reste de la plaque (ADR 0030) : tension, gaz, fluide, année, poids, températures… et tout couple « libellé, valeur »
 * lisible, même inconnu. Le modèle et le numéro de série ont leurs champs, ils n'y sont pas repris.
 */
export function readDetails(lines: string[], powerKw: number | null): PlateDetail[] {
  const details = new Map<string, string[]>();
  const add = (label: string, value: string) => {
    if (CONTACT.test(label)) return;
    const name = (label.charAt(0).toLocaleUpperCase('fr') + label.slice(1)).replace(/[\s.:-]+$/u, (end) => (/(?:max|min)\.$/u.test(label) ? end : '')).slice(0, 60);
    const clean = value
      .replace(/^[\s:.=-]+(?=\D)|[\s,;:]+$/gu, '')
      .replace(/(\d)(?=(?:V|Hz|A|kW|W|kg|g|L|bar|mbar|kPa|°C)$)/u, '$1 ')
      .slice(0, 100);
    if (!name || !clean) return;
    const values = details.get(name) ?? [];
    if (!values.includes(clean)) details.set(name, [...values, clean]);
  };

  // Un libellé seul sur sa ligne va avec la suivante
  const texts = lines.flatMap((line) => line.split(/\s{2,}|[|;]/u)).map((text) => text.trim()).filter(Boolean);
  texts.forEach((text, index) => {
    const own = startsWith(text, [SERIAL, MODEL, WEAK_SERIAL, WEAK_MODEL]);
    const previous = own ? null : knownLabel(texts[index - 1] ?? '');
    const { label, rest, colon } = own ? { label: '', rest: text, colon: false } : split(text);
    const known = knownLabel(label) ?? (label ? null : previous);
    if (known === 'Indice de protection' && /^[X\d][X\d]?$/iu.test(rest)) return add(known, `IP${rest}`);
    const found = quantities(rest);
    if (known && TEXT_LABELS.has(known)) {
      if (known !== 'Année de fabrication' || /(?:19|20)\d{2}/u.test(rest)) add(known, rest);
      return;
    }
    found.forEach((item, n) => {
      const written = n === 0 ? (known ?? (colon || (item.named && label) ? label : null)) : null;
      const fallback = n > 0 && /g$/iu.test(item.value) && found[n - 1]?.label === 'Fluide frigorigène' ? 'Charge de fluide' : item.label;
      const name = written ?? fallback;
      if (name) add(name, item.value);
    });
    if (found.length === 0 && colon && rest.length <= 60) add(known ?? label, rest);
  });

  // La puissance retenue pour la fiche a déjà son champ
  const shown = powerKw === null ? [] : [`${powerKw}kw`, `${powerKw * 1000}w`];
  return [...details]
    .map(([label, values]) => ({
      label,
      value: values
        .filter((value) => !/^puissance/iu.test(label) || !shown.includes(value.toLowerCase().replace(/\s/gu, '').replace(',', '.')))
        .join(', ')
        .slice(0, 100),
    }))
    .filter(({ value }) => value)
    .slice(0, MAX_DETAILS);
}
