// Règle du propriétaire (ADR 0019) : rien sur les utilisateurs n'est envoyé au modèle. Le contexte est
// CONSTRUIT champ par champ à partir de valeurs choisies (voir diagnoser.ts et collectors.ts) ; ce module fournit les deux outils
// de cette construction et le contrôle final.

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const PHONE_FR = /(?:\+33\s?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/;
const IPV4 = /\b(?:\d{1,3}\.){3}\d{1,3}\b/;

const PATTERNS: [string, RegExp][] = [
  ['email', EMAIL],
  ['uuid', UUID],
  ['phone', PHONE_FR],
  ['ipv4', IPV4],
];

/** Contrôle final avant l'envoi : renvoie le type de motif trouvé (jamais la valeur), ou null. */
export function findPersonalData(serialized: string): string | null {
  for (const [name, pattern] of PATTERNS) {
    if (pattern.test(serialized)) return name;
  }
  return null;
}

// Masquage du texte des journaux d'application (décision du propriétaire du 2026-12-20, ADR 0019) : le texte des
// erreurs est envoyé au modèle APRÈS remplacement de tout ce qui peut désigner une personne ou ouvrir un accès.
// L'ordre compte : jetons et adresses avant les motifs plus courts qu'ils contiennent.
const MASKS: [RegExp, string][] = [
  [/eyJ[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]{5,}\.[A-Za-z0-9_-]*/g, '<token>'],
  [/\b(Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 <token>'],
  [
    /\b(password|passwd|pwd|secret|token|api[_-]?key|apikey|authorization|cookie|signature|otp)(["']?\s*[:=]\s*["']?)[^\s"',;&}]+/gi,
    '$1$2<secret>',
  ],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '<email>'],
  [/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, '<id>'],
  [/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '<ip>'],
  [/\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi, '<ip>'],
  [/(?:\+33\s?|\b0)[1-9](?:[\s.-]?\d{2}){4}\b/g, '<phone>'],
  [/\+\d{1,3}[\s.-]?\d(?:[\s.-]?\d){7,13}\b/g, '<phone>'],
  // Paramètres d'adresse (identifiants, liens de connexion)
  [/\?[^\s"'<>]+/g, '?<query>'],
  // Jetons longs : hexadécimal, base64, identifiants mêlant lettres et chiffres
  [/\b[0-9a-f]{24,}\b/gi, '<token>'],
  [/(?=[A-Za-z0-9+_-]*\d)(?=[A-Za-z0-9+_-]*[A-Za-z])[A-Za-z0-9+_-]{32,}={0,2}/g, '<token>'],
  [/\b(?=[a-z0-9]*\d)(?=[a-z0-9]*[a-z])[a-z0-9]{20,}\b/gi, '<id>'],
  [/\b\d{6,}\b/g, '<n>'],
];

const ANSI_COLOR = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, 'g');

/** Remplace dans un texte tout ce qui peut désigner une personne ou un secret par un repère (`<email>`, `<id>`…). */
export function maskPersonalData(text: string): string {
  let masked = text;
  for (const [pattern, replacement] of MASKS) masked = masked.replace(pattern, replacement);
  return masked;
}

/**
 * Texte prêt pour le modèle : masqué, une ligne, tronqué. Null si le contrôle final trouve encore un motif
 * (la ligne est alors écartée, jamais envoyée).
 */
export function safeText(text: string, maxLength: number): string | null {
  // Codes de couleur du terminal (journaux Nest) retirés avant tout
  const plain = text.replace(ANSI_COLOR, '').replace(/\s+/g, ' ').trim();
  const masked = maskPersonalData(plain).slice(0, maxLength);
  return findPersonalData(masked) ? null : masked;
}

/**
 * Gabarit d'une route : sans hôte ni paramètres, segments identifiants remplacés par `:id`
 * (UUID, nombres, jetons longs, adresses e-mail). Exemple : /v1/requests/3f2a…/quotes?x=1 → /v1/requests/:id/quotes
 */
export function routeTemplate(url: string): string {
  let path: string;
  try {
    path = new URL(url, 'http://local').pathname;
  } catch {
    return '/:invalid';
  }
  const segments = path
    .split('/')
    .filter((s) => s.length > 0)
    .slice(0, 8)
    .map((segment) => {
      const decoded = safeDecode(segment);
      if (UUID.test(decoded) || EMAIL.test(decoded)) return ':id';
      if (/^\d+$/.test(decoded)) return ':id';
      if (decoded.length > 24 || /[^A-Za-z0-9._-]/.test(decoded)) return ':id';
      if (/\d/.test(decoded) && decoded.length > 12) return ':id';
      return decoded;
    });
  return `/${segments.join('/')}`;
}

function safeDecode(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** Classe de réponse HTTP (2xx, 4xx, 5xx…). */
export function statusClass(status: number | undefined): string {
  if (!status || status < 100 || status > 599) return 'unknown';
  return `${Math.floor(status / 100)}xx`;
}
