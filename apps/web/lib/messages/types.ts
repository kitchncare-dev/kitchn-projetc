// Messagerie liée à une demande (F22) : formes renvoyées par l'API, communes au restaurateur (R03) et au
// technicien (T13). L'API décide si la conversation est ouverte et qui peut écrire (allowed_actions).

import type { StoredMedia } from "@/lib/media";

export type MessageSide = "CUSTOMER" | "TECHNICIAN";

export type Message = {
  id: string;
  assignment_id: string;
  author_side: MessageSide;
  author_first_name: string;
  mine: boolean;
  body: string | null;
  photo: ({ size_bytes: number } & StoredMedia) | null;
  created_at: string;
  /** Message en attente, vu de son auteur seul : il part à cette heure, sauf s'il complète un numéro de téléphone. */
  held_until?: string | null;
};

export type Conversation = {
  open: boolean;
  allowed_actions: string[];
  items: Message[];
  /** Messages en attente de la personne connectée (absent d'une copie gardée avant cette version). */
  held?: Message[];
  /** Messages retirés avant d'avoir été lus (morceaux d'un numéro de téléphone) : à enlever de l'écran. */
  withdrawn?: string[];
  total: number;
  /** Messages de l'autre côté reçus depuis la dernière ouverture de la messagerie par la personne connectée. */
  unread_count: number;
};

/** Longueur maximale d'un message, contrôlée aussi par l'API. */
export const MESSAGE_MAX_LENGTH = 2000;
/** Photo : 10 Mo au plus (ADR 0008), contrôlé aussi par l'API. */
export const MESSAGE_PHOTO_MAX_BYTES = 10 * 1024 * 1024;

export type SendResult = { ok: true; message: Message } | { ok: false; message: string; kind: string };
