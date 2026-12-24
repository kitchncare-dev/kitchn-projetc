"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";

import { Conversation, type ConversationProps } from "@/components/messages/conversation";
import { RowChevron, RowMeta, RowTitle, rowLinkClass } from "@/components/ui/row-list";
import { Sheet } from "@/components/ui/sheet";
import { Status } from "@/components/ui/status";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import type { Conversation as ConversationData } from "@/lib/messages/types";

// Ligne « Messages » de R03 et T13 (F22) : nombre de messages non lus, puis messagerie en plein écran
// (téléphone) ou en grande fenêtre (ordinateur). Un message n'est lu que messagerie ouverte, pas sur la page :
// l'ouverture enregistre la lecture (API), le nombre revient à zéro. Fermée, la ligne relit le nombre toutes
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
        // relecture impossible : le nombre garde sa dernière valeur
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
      triggerClassName={rowLinkClass}
      row={
        <>
          <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted">
            <MessageSquare className="size-6" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <RowTitle>
              Messages{unread > 0 ? <span className="sr-only">, {unreadText}</span> : null}
            </RowTitle>
            {unread > 0 ? (
              <Status tone="todo">{unreadText}</Status>
            ) : detail ? (
              <RowMeta className="truncate">{detail}</RowMeta>
            ) : null}
          </span>
          <RowChevron />
        </>
      }
    >
      <Conversation {...conversation} onRead={onRead} />
    </Sheet>
  );
}
