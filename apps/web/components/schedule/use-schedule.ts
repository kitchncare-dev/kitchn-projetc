"use client";

import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { bffGet } from "@/lib/offline/bff";
import { SCHEDULE_BFF_PATH, scheduleKey, type SchedulePage, type ScheduleSide } from "@/lib/schedule/types";

/**
 * Planning en cache (ADR 0013) : lisible hors ligne, relu en ligne. La copie du serveur, si elle est plus récente,
 * remplace aussitôt celle de l'appareil (le cache l'emporte sinon sur initialData).
 */
export function useSchedule(side: ScheduleSide, ownerId: string, initial: SchedulePage | null) {
  const queryClient = useQueryClient();
  const key = scheduleKey(side, ownerId);
  const query = useQuery({
    queryKey: key,
    queryFn: ({ signal }) => bffGet<SchedulePage>(SCHEDULE_BFF_PATH[side], signal),
    initialData: initial ?? undefined,
    initialDataUpdatedAt: initial?.fetchedAt,
  });
  const updatedAt = query.dataUpdatedAt;
  useEffect(() => {
    if (initial && initial.fetchedAt > updatedAt)
      queryClient.setQueryData(scheduleKey(side, ownerId), initial, { updatedAt: initial.fetchedAt });
  }, [initial, updatedAt, queryClient, side, ownerId]);
  return query;
}
