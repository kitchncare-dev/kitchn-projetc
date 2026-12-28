"use client";

import { useSyncExternalStore } from "react";

import { messageThreads, type Thread } from "@/lib/messages/outbox";

/** Brouillon et messages pas encore confirmés d'une conversation. */
export function useThread(href: string): Thread {
  return useSyncExternalStore(messageThreads.subscribe, () => messageThreads.get(href), messageThreads.getServer);
}
