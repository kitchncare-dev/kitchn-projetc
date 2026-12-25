import { plain, spellsPhone, withoutDates } from './spoken-phone.js';

/** Règles de la messagerie d'une demande (F22), sans dépendance : testées seules. */

/** Longueur maximale d'un message (caractères). */
export const MAX_MESSAGE_LENGTH = 2000;
/** Photos au plus par conversation (une affectation) : borne le stockage. */
export const MAX_MESSAGE_PHOTOS = 50;
/** Messages renvoyés au plus (les plus récents), dans l'ordre chronologique. */
export const MAX_LISTED_MESSAGES = 300;
/**
 * Lecture à partir d'un message déjà reçu : on relit aussi les 30 s qui le précèdent, car un message daté avant peut
 * être enregistré après (envoi d'une photo en cours). Le lecteur fusionne par identifiant.
 */
export const INCREMENTAL_OVERLAP_MS = 30_000;
/** Une notification au plus par conversation et par destinataire dans cette fenêtre. */
export const NOTIFICATION_WINDOW_MS = 10 * 60_000;
/** Suite possible d'un numéro de téléphone : le message attend ce délai avant de partir (R23). */
export const PHONE_HOLD_MS = 2 * 60_000;
/** Messages précédents relus pour reconnaître un numéro découpé. */
export const SPLIT_PHONE_WINDOW_MS = 30 * 60_000;
export const SPLIT_PHONE_MESSAGES = 20;
/** Longueur de l'extrait du message dans la notification. */
export const EXCERPT_LENGTH = 120;

export type MessageSide = 'CUSTOMER' | 'TECHNICIAN';

/**
 * Clé de dédoublonnage de la notification d'un nouveau message : une seule par fenêtre de 10 minutes, par
 * conversation et par destinataire, pour ne pas inonder le centre de notifications pendant un échange.
 */
export function messageNotificationKey(
  assignmentId: string,
  recipientId: string,
  now: Date,
): string {
  const window = Math.floor(now.getTime() / NOTIFICATION_WINDOW_MS);
  return `message.created:${assignmentId}:${recipientId}:${window}`;
}

/** Texte de la notification : prénom de l'auteur et début du message (ou mention de la photo). */
export function notificationBody(
  authorFirstName: string,
  body: string | null,
): string {
  if (!body) return `${authorFirstName} vous a envoyé une photo.`;
  const flat = body.replace(/\s+/g, ' ').trim();
  const excerpt =
    flat.length > EXCERPT_LENGTH
      ? `${flat.slice(0, EXCERPT_LENGTH - 1).trimEnd()}…`
      : flat;
  return `${authorFirstName} : ${excerpt}`;
}

/** Actions permises dans la conversation : écrire tant qu'elle est ouverte, avec la permission message.send. */
export function conversationActions(open: boolean, canSend: boolean): string[] {
  return open && canSend ? ['send_message'] : [];
}

/** Coordonnée détectée dans un message (modération automatique). */
export type ContactKind = 'link' | 'email' | 'phone' | 'app';

const SEP = String.raw`[\s.\-/]*`;
const CONTACT_PATTERNS: [ContactKind, RegExp][] = [
  [
    'email',
    /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\]|\baroba[sz]e?\b)\s*[a-z0-9-]+(?:\.[a-z0-9-]+)*\s*\.\s*[a-z]{2,}/i,
  ],
  // Fournisseur nommé, sans « point com » : « jean arobase gmail », « jean dupont chez hotmail »
  [
    'email',
    /(?:@|\baroba[sz]e?|\bat|\bchez|\bsur)\s*(?:g\s?mail|hotmail|outlook|yahoo|icloud|laposte\s*\.\s*net|wanadoo|proton\s?mail)\b/i,
  ],
  [
    'link',
    /https?:\/\/|\bwww\s*\.|\b[a-z0-9-]{2,}\s*\.\s*(?:com|fr|net|org|biz)\b|\b[a-z0-9-]{2,}\.(?:io|eu|be|ch|info|me|co|app|link|ly|site|online|shop|store|pro)\b/i,
  ],
  // Numéros français (06 12 34 56 78, 06.12.34.56.78, +33 6 12 34 56 78, 0033…) et internationaux (+xx…)
  [
    'phone',
    new RegExp(
      String.raw`(?:\+|\b00)${SEP}33${SEP}(?:\(0\))?${SEP}[1-9](?:${SEP}\d){8}|(?<!\d)0[1-9](?:${SEP}\d){8}(?!\d)|\+\d(?:${SEP}\d){7,13}`,
    ),
  ],
  [
    'app',
    /\b(?:w(?:h)?at+'?s?\s*ap+|telegram|snapchat|messenger|instagram|facebook|viber|skype|wa\.me)\b/i,
  ],
];

/**
 * Modération automatique de la messagerie : refuse les coordonnées (liens, e-mails, numéros de téléphone,
 * applications de messagerie) pour que les échanges restent sur la plateforme. Renvoie la première trouvée (e-mail avant lien :
 * une adresse contient un nom de domaine).
 * Les numéros écrits en lettres ou mal orthographiés sont lus par spoken-phone.ts.
 * Les montants (« 1 250 € »), heures (« 14h30 »), dates et références de pièces passent.
 */
export function contactDetailsIn(text: string): ContactKind | null {
  const clean = withoutDates(plain(text))
    // « exemple point fr » ; « point » reste un mot partout ailleurs
    .replace(/\s+(?:point|dot)\s+(?=(?:com|fr|net|org)\b)/g, '.');
  for (const [kind, pattern] of CONTACT_PATTERNS)
    if (pattern.test(clean)) return kind;
  return spellsPhone(text) ? 'phone' : null;
}

/** Message d'erreur de la modération, adressé à l'auteur. */
export const CONTACT_REFUSAL: Record<ContactKind, string> = {
  link: 'Les liens ne sont pas autorisés dans la messagerie',
  email: 'Les adresses e-mail ne sont pas autorisées dans la messagerie',
  phone: 'Les numéros de téléphone ne sont pas autorisés dans la messagerie',
  app: 'Les échanges doivent rester dans la messagerie de la plateforme',
};
