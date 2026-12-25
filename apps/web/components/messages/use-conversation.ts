"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { subscribeUnread } from "@/lib/customer/tracking";
import type { Conversation as ConversationData, Message } from "@/lib/messages/types";
import { bffGet, SessionLostError } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { useLive } from "@/lib/offline/live";
import { saveData } from "@/lib/offline/preload";
import { useAdaptivePolling } from "@/lib/offline/use-adaptive-polling";

// État d'une conversation (F22), gardé par la page de suivi, messagerie ouverte ou non (ADR 0027) : à l'annonce d'un
// message, une seule requête rapporte le message et le nombre de non lus. À l'ouverture, tout est déjà là. Sans flux
// temps réel, mêmes relevés qu'avant : 5 à 15 s messagerie ouverte, 15 à 30 s fermée.

const OPEN_MS = 5_000;
const OPEN_MAX_MS = 15_000;
const CLOSED_MS = 15_000;
const CLOSED_MAX_MS = 30_000;
const LIVE_TYPES = ["conversation.changed"] as const;
/** Photos préchargées : les dernières de la conversation, et chaque nouvelle ; jamais les vidéos. */
const PHOTOS_AHEAD = 6;
const PHOTO_MAX_BYTES = 3 * 1024 * 1024;

export type ConversationState = {
  data: ConversationData;
  refreshError: string | null;
  refresh: () => Promise<boolean>;
  /** La personne agit : la relecture revient à son écart court. */
  wake: () => void;
  /** Message envoyé d'ici, confirmé par l'API. */
  add: (message: Message) => void;
  /** Lecture enregistrée : plus rien de non lu. */
  markRead: () => void;
  setOpen: (open: boolean) => void;
};

/**
 * Copie à l'écran complétée par une relecture, entière ou partielle : seul l'état d'un média change, et un message
 * retiré par l'API disparaît. Rien de neuf : même objet, l'écran n'est pas redessiné.
 */
function merge(current: ConversationData, next: ConversationData): ConversationData {
  const known = new Map(current.items.map((message) => [message.id, message]));
  let changed =
    next.open !== current.open || next.total !== current.total || next.unread_count !== current.unread_count;
  if (JSON.stringify(next.held ?? []) !== JSON.stringify(current.held ?? [])) changed = true;
  if (next.allowed_actions.join() !== current.allowed_actions.join()) changed = true;
  for (const message of next.items) {
    const previous = known.get(message.id);
    if (previous && JSON.stringify(previous) === JSON.stringify(message)) continue;
    known.set(message.id, message);
    changed = true;
  }
  for (const id of next.withdrawn ?? []) if (known.delete(id)) changed = true;
  if (!changed) return current;
  const items = [...known.values()].sort(
    (a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id),
  );
  return { ...next, items };
}

export function useConversation({
  initial,
  href,
  liveId,
  tracked,
}: {
  /** Conversation lue par le serveur au chargement de la page. */
  initial: ConversationData;
  /** Route /bff de lecture de la conversation. */
  href: string;
  /** Identifiant annoncé par le temps réel : la demande (restaurateur) ou l'affectation (technicien). */
  liveId: string;
  /** Demande dont le suivi (R03) donne déjà le nombre de non lus : sans flux, aucun relevé messagerie fermée. */
  tracked?: string;
}): ConversationState {
  const offline = useIsOffline();
  const live = useLive();
  const [data, setData] = useState(initial);
  const [open, setOpen] = useState(false);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  // Une lecture enregistrée l'emporte sur une relecture partie avant elle
  const readAt = useRef(0);

  // Nouvelle copie du serveur (page relue) : elle complète ce que l'on a (ajusté pendant le rendu)
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setData((current) => merge(current, initial));
  }

  // Dernier message reçu du serveur (pas ceux que l'on vient d'envoyer) : la relecture repart de là
  const cursor = useRef(initial.items.at(-1)?.id);
  /** Relit la conversation, ou seulement la suite ; renvoie `true` si quelque chose a changé. */
  const read = useCallback(
    async (signal?: AbortSignal, onlyNew = false): Promise<boolean> => {
      const startedAt = Date.now();
      try {
        const after = onlyNew ? cursor.current : undefined;
        const next = await bffGet<ConversationData>(after ? `${href}?apres=${encodeURIComponent(after)}` : href, signal);
        const before = cursor.current;
        cursor.current = next.items.at(-1)?.id ?? before;
        const unread_count = startedAt > readAt.current ? next.unread_count : 0;
        setData((current) => merge(current, { ...next, unread_count }));
        setRefreshError(null);
        return cursor.current !== before;
      } catch (cause) {
        if (signal?.aborted) return false;
        setRefreshError(
          cause instanceof SessionLostError
            ? "Votre session a expiré : rechargez la page pour voir les nouveaux messages."
            : "Nouveaux messages indisponibles pour le moment.",
        );
        return false;
      }
    },
    [href],
  );

  // Une vidéo en préparation change d'état sans nouveau message, et sans annonce : la conversation entière est relue
  // jusque-là
  const converting =
    open && data.items.some((message) => ["PENDING", "PROCESSING"].includes(message.photo?.status ?? ""));
  // Flux ouvert : ouvrir la messagerie ne relance rien, tout est déjà là
  const close = open && (!live || converting);
  const wake = useAdaptivePolling((signal) => read(signal, !converting), {
    enabled: data.open && !offline,
    baseMs: close ? OPEN_MS : CLOSED_MS,
    maxMs: close ? OPEN_MAX_MS : CLOSED_MAX_MS,
    periodic: live || open || !tracked,
    immediate: close, // sinon, la page vient d'être lue
    liveTypes: converting ? undefined : LIVE_TYPES,
    liveId,
  });

  // Sans flux, restaurateur : le suivi annonce un nombre différent, la conversation est relue
  const unread = data.unread_count;
  useEffect(() => {
    if (!tracked) return;
    return subscribeUnread(tracked, (count, startedAt) => {
      if (startedAt > readAt.current && count !== unread) void read(undefined, true);
    });
  }, [tracked, unread, read]);

  // Photos : gardées en mémoire tant que la page est ouverte (le cache du navigateur les oublie au bout de 5 min),
  // affichées sans attendre à l'ouverture
  const photos = data.items
    .filter(({ photo }) => photo?.mime_type.startsWith("image/") && !photo.expired && photo.size_bytes <= PHOTO_MAX_BYTES)
    .slice(-PHOTOS_AHEAD)
    .map(({ id }) => id)
    .join();
  const loaded = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    if (!photos || offline || saveData()) return;
    for (const id of photos.split(",")) {
      if (loaded.current.has(id)) continue;
      const image = new Image();
      loaded.current.set(id, image);
      image.fetchPriority = "low";
      image.src = `${href}/${encodeURIComponent(id)}`;
    }
  }, [photos, offline, href]);

  const add = useCallback((message: Message) => {
    setData((current) =>
      message.held_until
        ? { ...current, held: [...(current.held ?? []).filter((m) => m.id !== message.id), message] }
        : current.items.some((m) => m.id === message.id)
        ? current
        : { ...current, items: [...current.items, message], total: current.total + 1 },
    );
  }, []);
  const markRead = useCallback(() => {
    readAt.current = Date.now();
    setData((current) => (current.unread_count === 0 ? current : { ...current, unread_count: 0 }));
  }, []);
  const refresh = useCallback(() => read(), [read]);

  return { data, refreshError, refresh, wake, add, markRead, setOpen };
}
