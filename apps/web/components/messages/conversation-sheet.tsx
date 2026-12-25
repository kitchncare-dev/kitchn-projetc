"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, MessageSquare } from "lucide-react";

import { Conversation, type ConversationProps } from "@/components/messages/conversation";
import { Sheet } from "@/components/ui/sheet";
import { subscribeUnread } from "@/lib/customer/tracking";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { useAdaptivePolling } from "@/lib/offline/use-adaptive-polling";

// Ligne « Messages » de R03 et T13 (F22) : pastille du nombre de messages non lus, puis messagerie en plein écran
// (téléphone) ou en grande fenêtre (ordinateur). Un message n'est lu que messagerie ouverte, pas sur la page :
// l'ouverture enregistre la lecture (API), la pastille revient à zéro. Le nombre vient d'une lecture
// légère, jamais de la conversation entière (ADR 0027).

const UNREAD_MS = 15_000;
const UNREAD_MAX_MS = 30_000;
const LIVE_TYPES = ["conversation.changed"] as const;

export function ConversationSheet({
  title,
  detail,
  unreadFrom,
  ...conversation
}: Omit<ConversationProps, "onRead"> & {
  /** Titre de la messagerie ouverte (« Messages avec Karim »). */
  title: string;
  /** Sous le libellé de la ligne : avec qui l'on échange. */
  detail?: string;
  /** D'où vient le nombre de messages non lus : le suivi de la demande (R03) ou sa propre route (T13). */
  unreadFrom: { trackedRequest: string } | { href: string };
}) {
  const { initial } = conversation;
  const offline = useIsOffline();
  const [unread, setUnread] = useState(initial.unread_count);
  // Une lecture enregistrée l'emporte sur une relecture partie avant elle
  const readAt = useRef(0);

  // Nouvelle copie du serveur (page rechargée) : son nombre fait foi (ajusté pendant le rendu).
  const [seen, setSeen] = useState(initial);
  if (seen !== initial) {
    setSeen(initial);
    setUnread(initial.unread_count);
  }

  const onRead = useCallback(() => {
    readAt.current = Date.now();
    setUnread(0);
  }, []);

  const onCount = useCallback((count: number, startedAt: number) => {
    if (startedAt > readAt.current) setUnread(count);
  }, []);

  // Restaurateur : le nombre arrive avec le suivi de la demande, déjà relu par la page (aucune requête de plus)
  const tracked = "trackedRequest" in unreadFrom ? unreadFrom.trackedRequest : null;
  useEffect(() => (tracked ? subscribeUnread(tracked, onCount) : undefined), [tracked, onCount]);

  // Technicien : relecture du nombre seul, de plus en plus espacée tant que rien n'arrive
  const countHref = "href" in unreadFrom ? unreadFrom.href : null;
  useAdaptivePolling(
    async (signal) => {
      if (!countHref) return false;
      const startedAt = Date.now();
      const { unread_count: count } = await bffGet<{ unread_count: number }>(countHref, signal);
      onCount(count, startedAt);
      return count !== unread;
    },
    {
      enabled: Boolean(countHref) && initial.open && !offline,
      baseMs: UNREAD_MS,
      maxMs: UNREAD_MAX_MS,
      immediate: false,
      liveTypes: LIVE_TYPES,
      liveId: conversation.liveId,
    },
  );

  const unreadText = unread === 1 ? "1 message non lu" : `${unread} messages non lus`;

  return (
    <Sheet
      openOnHash="conversation"
      fullScreen
      label="Messages"
      title={title}
      row={
        <span className="flex min-h-14 w-full items-center gap-4 py-3 text-left">
          <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
            <MessageSquare className="size-5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-medium">
              Messages{unread > 0 ? <span className="sr-only">, {unreadText}</span> : null}
            </span>
            {detail ? <span className="block truncate text-sm text-muted-foreground">{detail}</span> : null}
          </span>
          {unread > 0 ? (
            <span
              aria-hidden="true"
              className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-primary px-2 text-sm font-medium text-primary-foreground tabular-nums"
            >
              {unread > 99 ? "99+" : unread}
            </span>
          ) : null}
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </span>
      }
    >
      <Conversation {...conversation} onRead={onRead} />
    </Sheet>
  );
}
