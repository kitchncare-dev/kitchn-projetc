"use client";

import { useEffect } from "react";
import { ChevronRight, MessageSquare } from "lucide-react";

import { Conversation, type ConversationProps } from "@/components/messages/conversation";
import { useConversation } from "@/components/messages/use-conversation";
import { useThread } from "@/components/messages/use-thread";
import { Sheet } from "@/components/ui/sheet";
import { listenToThread, threadNotice } from "@/lib/messages/outbox";

// Ligne « Messages » de R03 et T13 (F22) : pastille du nombre de messages non lus, puis messagerie en plein écran
// (téléphone) ou en grande fenêtre (ordinateur). Un message n'est lu que messagerie ouverte, pas sur la page :
// l'ouverture enregistre la lecture (API), la pastille revient à zéro. Les messages arrivés
// entre-temps sont déjà chargés (use-conversation.ts).

export function ConversationSheet({
  title,
  detail,
  initial,
  liveId,
  tracked,
  ...conversation
}: Omit<ConversationProps, "conversation"> & {
  /** Titre de la messagerie ouverte (« Messages avec Karim »). */
  title: string;
  /** Sous le libellé de la ligne : avec qui l'on échange. */
  detail?: string;
} & Omit<Parameters<typeof useConversation>[0], "href">) {
  const state = useConversation({ initial, href: conversation.href, liveId, tracked });
  const { href } = conversation;
  const { add, refresh } = state;
  const notice = threadNotice(useThread(href));
  const holding = Boolean(state.data.held?.length);
  useEffect(
    () =>
      listenToThread(href, {
        sent: add,
        // Conversation fermée entre-temps (désistement), ou messages en attente bloqués avec celui-ci : relire
        refused: (kind) => {
          if (kind === "conflict" || holding) void refresh();
        },
      }),
    [href, add, refresh, holding],
  );
  const unread = state.data.unread_count;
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
            {notice ?? detail ? (
              <span className="block truncate text-sm text-muted-foreground">{notice ?? detail}</span>
            ) : null}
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
      <Conversation {...conversation} conversation={state} />
    </Sheet>
  );
}
