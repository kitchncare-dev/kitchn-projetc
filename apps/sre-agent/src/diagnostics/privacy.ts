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
