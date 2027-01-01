// Lecture d'un code (QR, Data Matrix, code-barres) de plaque signalétique (F32, ADR 0030), sur l'appareil.
// Même logique que PlateCode.swift de l'application iPhone : les deux suivent le même fichier de cas
// (apps/ios/KitchnCore/Tests/KitchnCoreTests/plate-codes.json). Un lien n'est jamais ouvert.

export type PlateCode = {
  brand?: string;
  model?: string;
  serial?: string;
  /** Code sans libellé : rien ne dit ce que c'est, il sert seulement à confirmer ce que lit le modèle. */
  raw?: string;
};

const LABELS: Record<"brand" | "model" | "serial", Set<string>> = {
  brand: new Set(["brand", "marque", "manufacturer", "mfr", "marke", "marca", "fabricant"]),
  model: new Set(["model", "modele", "modell", "modello", "modelo", "mod", "modelno", "modelnumber"]),
  serial: new Set([
    "sn", "serial", "serialno", "serialnumber", "serialnr", "serno", "serie", "seriennr", "seriennummer",
    "nserie", "noserie", "ndeserie", "nodeserie", "numerodeserie", "numeroserie", "matricola", "matricule",
  ]),
};
const MAX_LENGTH = 100;
const SEPARATOR = "\u001d";

/** Libellé réduit à ses lettres : « N° de série » → « ndeserie ». */
function labelField(label: string): keyof typeof LABELS | null {
  const letters = label.normalize("NFD").toLowerCase().replace(/[^a-z]/g, "");
  for (const field of ["brand", "model", "serial"] as const) if (LABELS[field].has(letters)) return field;
  return null;
}

/** Clé de contrôle d'un GTIN à 14 chiffres. */
function isGtin(value: string): boolean {
  if (!/^\d{14}$/.test(value)) return false;
  const sum = [...value].reduce((total, digit, index) => total + Number(digit) * (index % 2 ? 1 : 3), 0);
  return sum % 10 === 0;
}

function put(result: PlateCode, field: keyof typeof LABELS, value: string) {
  const clean = value.trim();
  if (clean && clean.length <= MAX_LENGTH) result[field] ??= clean;
}

/** Identifiants GS1 utiles : 21 (numéro de série), 240 (référence du fabricant). */
function putIdentifier(result: PlateCode, identifier: string, value: string) {
  if (identifier === "21") put(result, "serial", value);
  if (identifier === "240") put(result, "model", value);
}

function decoded(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Lien : chemin GS1 (/01/{gtin}/21/{série}) ou paramètres nommés (?sn=…). */
function fromLink(text: string): PlateCode {
  const result: PlateCode = {};
  const [address = "", query = ""] = text.split("#")[0].split("?");
  const parts = address.split("/").map(decoded);
  const at = parts.findIndex((part, index) => index > 2 && part === "01" && isGtin(parts[index + 1] ?? ""));
  if (at >= 0) for (let i = at + 2; i + 1 < parts.length; i += 2) putIdentifier(result, parts[i], parts[i + 1]);
  for (const pair of query.split("&")) {
    const [name = "", value = ""] = pair.split("=");
    const field = labelField(decoded(name));
    if (field) put(result, field, decoded(value.replace(/\+/g, " ")));
  }
  return result;
}

/** Identifiants écrits entre parenthèses : (01)…(21)… */
function fromParentheses(text: string): PlateCode | null {
  const items = [...text.matchAll(/\((\d{2,4})\)([^(]*)/g)];
  if (items[0]?.[1] !== "01" || items[0].index !== 0 || !isGtin(items[0][2].trim())) return null;
  const result: PlateCode = {};
  for (const [, identifier, value] of items) putIdentifier(result, identifier, value);
  return result;
}

const FIXED: Record<string, number> = { "11": 6, "12": 6, "13": 6, "15": 6, "16": 6, "17": 6, "20": 2 };

/** Identifiants à la suite : 01{gtin} puis les autres, séparés par le caractère GS. null si tout ne se lit pas. */
function fromElements(text: string): PlateCode | null {
  let rest = text.startsWith(SEPARATOR) ? text.slice(1) : text;
  if (!rest.startsWith("01") || !isGtin(rest.slice(2, 16))) return null;
  rest = rest.slice(16);
  const result: PlateCode = {};
  while (rest) {
    if (rest.startsWith(SEPARATOR)) {
      rest = rest.slice(1);
      continue;
    }
    const identifier = ["240", "241", "250"].find((id) => rest.startsWith(id)) ?? rest.slice(0, 2);
    const fixed = FIXED[identifier];
    if (!fixed && !["10", "21", "240", "241", "250"].includes(identifier)) return null;
    rest = rest.slice(identifier.length);
    const end = fixed ?? (rest.indexOf(SEPARATOR) < 0 ? rest.length : rest.indexOf(SEPARATOR));
    if (rest.length < end || end === 0) return null;
    putIdentifier(result, identifier, rest.slice(0, end));
    rest = rest.slice(end);
  }
  return result;
}

/** Texte libellé : « S/N : … », une information par ligne ou séparées par ; | , */
function fromLabels(text: string): PlateCode | null {
  const result: PlateCode = {};
  let labelled = false;
  for (const segment of text.replace(/["{}]/g, "").split(/[\n\r\t;|,]+/)) {
    const match = /^\s*([^:=]{1,25})[:=](.*)$/.exec(segment) ?? /^\s*(\S{2,10})\s+(\S+)\s*$/.exec(segment);
    if (!match) continue;
    const field = labelField(match[1]);
    if (/[:=]/.test(segment)) labelled = true;
    if (field) {
      labelled = true;
      put(result, field, match[2]);
    }
  }
  return labelled ? result : null;
}

export function parsePlateCode(source: string): PlateCode {
  const text = source.trim();
  if (!text) return {};
  if (/^https?:\/\//i.test(text)) return fromLink(text);
  const known = fromParentheses(text) ?? fromElements(text) ?? fromLabels(text);
  if (known) return known;
  return text.length <= MAX_LENGTH ? { raw: text } : {};
}
