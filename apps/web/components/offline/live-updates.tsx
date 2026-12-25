"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

import { NOTIFICATIONS_KEY } from "@/lib/customer/notifications";
import { ONGOING_KEY } from "@/lib/customer/ongoing";
import { REQUESTS_KEY } from "@/lib/customer/requests";
import { subscribeLive, useLive, useLiveConnection, useLiveEvents, type LiveType } from "@/lib/offline/live";
import { usePreloadVersions } from "@/lib/offline/preload";
import { MISSION_MAP_KEY } from "@/lib/technician/mission-map";
import { ASSIGNMENTS_KEY, OFFERS_KEY } from "@/lib/technician/offers";

// Temps réel (ADR 0027) : ouvre le flux et fait relire les listes affichées que l'événement concerne.

const KEYS: Record<LiveType, readonly string[]> = {
  "request.changed": [REQUESTS_KEY, ONGOING_KEY],
  "assignment.changed": [ASSIGNMENTS_KEY, MISSION_MAP_KEY],
  "offers.changed": [OFFERS_KEY, MISSION_MAP_KEY],
  "notifications.changed": [NOTIFICATIONS_KEY],
  "conversation.changed": [],
};
const ALL_KEYS = [...new Set(Object.values(KEYS).flat())];
/** Une même action annonce souvent plusieurs changements : une seule relecture. */
const GROUP_MS = 250;

export function LiveUpdates() {
  const client = useQueryClient();
  const live = useLive();
  const pending = useRef(new Set<string>());
  const timer = useRef<number | undefined>(undefined);
  useLiveConnection();
  usePreloadVersions();

  function reread(keys: readonly string[]) {
    if (!keys.length) return;
    for (const key of keys) pending.current.add(key);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      // Seules les listes à l'écran sont relues ; les autres le seront à leur prochain affichage
      for (const key of pending.current) void client.invalidateQueries({ queryKey: [key] });
      pending.current.clear();
    }, GROUP_MS);
  }

  useLiveEvents((event) => reread(event ? KEYS[event.type] ?? [] : ALL_KEYS));

  // Flux ouvert après une période sans : ce qui a changé entre-temps
  const wasLive = useRef(false);
  useEffect(() => {
    if (live && !wasLive.current) for (const key of ALL_KEYS) void client.invalidateQueries({ queryKey: [key] });
    wasLive.current = live;
  }, [live, client]);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return null;
}

/** T13 : la page de la mission est relue quand elle change (devis accepté, code donné, demande annulée). */
export function MissionWatch({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  useEffect(() => {
    let refreshTimer: number | undefined;
    const stop = subscribeLive({ types: ["assignment.changed"], id: assignmentId }, () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => router.refresh(), GROUP_MS);
    });
    return () => {
      stop();
      window.clearTimeout(refreshTimer);
    };
  }, [assignmentId, router]);
  return null;
}
