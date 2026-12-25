"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Bell } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import {
  UNREAD_COUNT_BFF_PATH,
  unreadCountKey,
  type UnreadCount,
} from "@/lib/customer/notifications";
import { pendingReads, unreadShown } from "@/lib/customer/notifications-outbox";
import { bffGet } from "@/lib/offline/bff";
import { useLiveInterval } from "@/lib/offline/live";

// Cloche de l'en-tête (P13) : pastille des non lues, lue dans le cache client. Une notification ouverte, même
// hors ligne, la fait baisser tout de suite (lecture en file, ADR 0013).

export function NotificationBell({
  ownerId,
  initial,
  href = "/notifications",
}: {
  ownerId: string;
  /** Centre de notifications de l'espace. */
  href?: string;
  /** Compteur lu par le serveur au premier rendu ; `null` si l'API ne répondait pas. */
  initial: UnreadCount | null;
}) {
  const every = useLiveInterval();
  const query = useQuery({
    queryKey: unreadCountKey(ownerId),
    queryFn: ({ signal }) => bffGet<UnreadCount>(UNREAD_COUNT_BFF_PATH, signal),
    initialData: initial ?? undefined,
    initialDataUpdatedAt: initial?.fetchedAt,
    refetchInterval: every(60_000),
  });
  const outbox = useOutbox();
  const fetchedAt = query.data?.fetchedAt ?? 0;
  const count = query.data
    ? unreadShown(query.data.unread_count, pendingReads(outbox, fetchedAt), fetchedAt)
    : 0;
  const label = count > 0 ? `Notifications, ${count} non lue${count > 1 ? "s" : ""}` : "Notifications";

  return (
    <Link
      href={href}
      aria-label={label}
      className="relative flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Bell aria-hidden="true" className="size-5" />
      {count > 0 ? (
        <span
          aria-hidden="true"
          className="absolute top-1.5 right-1.5 flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-medium text-primary-foreground"
        >
          {count > 9 ? "9+" : count}
        </span>
      ) : null}
    </Link>
  );
}
