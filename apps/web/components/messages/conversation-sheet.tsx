"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, MessageSquare } from "lucide-react";

import { Conversation, type ConversationProps } from "@/components/messages/conversation";
import { Sheet } from "@/components/ui/sheet";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import type { Conversation as ConversationData } from "@/lib/messages/types";

// Ligne « Messages » de R03 et T13 (F22) : pastille du nombre de messages non lus, puis messagerie en plein écran
// (téléphone) ou en grande fenêtre (ordinateur). Un message n'est lu que messagerie ouverte, pas sur la page :
// l'ouverture enregistre la lecture (API), la pastille revient à zéro. Fermée, la ligne relit le nombre toutes
// les 15 secondes tant que la page est visible et la conversation ouverte.

const UNREAD_POLL_MS = 15_000;

export function ConversationSheet({
  title,
  detail,
  ...conversation
}: Omit<ConversationProps, "onRead"> & {
  /** Titre de la messagerie ouverte (« Messages avec Karim »). */
  title: string;
  /** Sous le libellé de la ligne : avec qui l'on échange. */
  detail?: string;
}) {
  const { initial, href } = conversation;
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

  useEffect(() => {
    if (!initial.open || offline) return;
    const controller = new AbortController();
    const tick = async () => {
      if (document.visibilityState !== "visible") return;
      const startedAt = Date.now();
      try {
        const next = await bffGet<ConversationData>(href, controller.signal);
        if (startedAt > readAt.current) setUnread(next.unread_count);
      } catch {
        // relecture impossible : la pastille garde sa dernière valeur
      }
    };
    const timer = window.setInterval(() => void tick(), UNREAD_POLL_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [href, initial.open, offline]);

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
