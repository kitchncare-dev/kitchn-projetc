/** Règles de la messagerie d'une demande (F22), sans dépendance : testées seules. */

/** Longueur maximale d'un message (caractères). */
export const MAX_MESSAGE_LENGTH = 2000;
/** Photos au plus par conversation (une affectation) : borne le stockage. */
export const MAX_MESSAGE_PHOTOS = 50;
/** Messages renvoyés au plus (les plus récents), dans l'ordre chronologique. */
export const MAX_LISTED_MESSAGES = 300;
/** Une notification au plus par conversation et par destinataire dans cette fenêtre. */
export const NOTIFICATION_WINDOW_MS = 10 * 60_000;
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
