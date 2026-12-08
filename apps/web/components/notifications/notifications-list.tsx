"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, ChevronRight } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { toast } from "@/components/ui/toaster";
import {
  NOTIFICATIONS_PAGE_SIZE,
  notificationsBffPath,
  notificationsKey,
  safeInternalLink,
  type Notification,
  type NotificationsPage,
} from "@/lib/customer/notifications";
import {
  NOTIFICATIONS_READ_ALL_KIND,
  NOTIFICATION_READ_KIND,
  isRead,
  pendingReads,
  unreadShown,
  type ReadAllVariables,
  type ReadVariables,
} from "@/lib/customer/notifications-outbox";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { enqueue } from "@/lib/offline/outbox";
import { cn } from "@/lib/utils";

// Liste P13 (espaces restaurateur et technicien) branchée sur le cache client (ADR 0013) : premier affichage rendu par le serveur, puis cache
// persistant, relu en arrière-plan. Une lecture (une notification, ou toutes) est appliquée tout de suite et
// mise en file : elle part dès que le réseau le permet, sans bloquer l'ouverture du lien.

const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

function listHref(basePath: string, unreadOnly: boolean, page: number) {
  const params = new URLSearchParams();
  if (unreadOnly) params.set("non-lues", "1");
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}

/** Ce qui change d'un espace à l'autre : adresse du centre, texte et lien de l'état vide. */
export type NotificationsSpace = {
  basePath: string;
  emptyText: string;
  emptyAction: { href: string; label: string };
};

export function NotificationsList({
  ownerId,
  unreadOnly,
  page,
  initial,
  space,
}: {
  ownerId: string;
  unreadOnly: boolean;
  page: number;
  initial: NotificationsPage;
  space: NotificationsSpace;
}) {
  const offline = useIsOffline();
  const query = useQuery({
    queryKey: notificationsKey(ownerId, unreadOnly, page),
    queryFn: ({ signal }) => bffGet<NotificationsPage>(notificationsBffPath(unreadOnly, page), signal),
    initialData: initial,
    initialDataUpdatedAt: initial.fetchedAt,
  });
  const outbox = useOutbox();
  const { items, total, unread_count: serverUnread, fetchedAt } = query.data;
  const pending = pendingReads(outbox, fetchedAt);
  const unread = unreadShown(serverUnread, pending, fetchedAt);
  const pages = Math.max(1, Math.ceil(total / NOTIFICATIONS_PAGE_SIZE));
  const stale = offline || query.isError;

  function markRead(notification: Notification) {
    if (isRead(notification, pending, fetchedAt)) return;
    void enqueue<ReadVariables>({
      kind: NOTIFICATION_READ_KIND,
      ownerId,
      variables: { notificationId: notification.id },
      fileIds: [],
      label: `Lecture : ${notification.title}`,
    });
  }

  function markAllRead() {
    void enqueue<ReadAllVariables>({
      kind: NOTIFICATIONS_READ_ALL_KIND,
      ownerId,
      variables: { at: Date.now() },
      fileIds: [],
      label: "Notifications marquées comme lues",
    });
    toast({ title: "Toutes les notifications sont marquées comme lues." });
  }

  return (
    <>
      {stale ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : notifications du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}

      {items.length === 0 ? (
        <div className="border-y border-border py-8">
          <h2 className="text-xl font-semibold">
            {unreadOnly ? "Tout est lu" : "Aucune notification pour l'instant"}
          </h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            {unreadOnly
              ? "Vous avez pris connaissance de toutes vos notifications."
              : space.emptyText}
          </p>
          {unreadOnly ? (
            <Link
              href={space.basePath}
              className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}
            >
              Voir toutes les notifications
            </Link>
          ) : (
            <Link
              href={space.emptyAction.href}
              className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}
            >
              {space.emptyAction.label}
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {unread > 0 ? `${unread} non lue${unread > 1 ? "s" : ""}` : "Tout est lu"}
              {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
            </p>
            {unread > 0 ? (
              <Button variant="outline" size="touch" onPress={markAllRead}>
                <CheckCheck aria-hidden="true" data-icon="inline-start" />
                Tout marquer comme lu
              </Button>
            ) : null}
          </div>
          <ul className="flex flex-col gap-2 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
            {items.map((item) => (
              <NotificationRow
                key={item.id}
                notification={item}
                read={isRead(item, pending, fetchedAt)}
                onOpen={() => markRead(item)}
              />
            ))}
          </ul>
        </>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link
              href={listHref(space.basePath, unreadOnly, page - 1)}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus récentes
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link
              href={listHref(space.basePath, unreadOnly, page + 1)}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus anciennes
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function NotificationRow({
  notification,
  read,
  onOpen,
}: {
  notification: Notification;
  read: boolean;
  onOpen: () => void;
}) {
  const link = safeInternalLink(notification.link);
  const content = (
    <>
      <span
        aria-hidden="true"
        className={cn("mt-2 size-2.5 shrink-0 rounded-full", read ? "bg-transparent" : "bg-primary")}
      />
      <span className="min-w-0 flex-1">
        <span className={cn("block", read ? "font-normal" : "font-semibold")}>
          {read ? null : <span className="sr-only">Non lue : </span>}
          {notification.title}
        </span>
        <span className="mt-0.5 block text-sm text-muted-foreground">{notification.body}</span>
        <span className="mt-1 block text-sm text-muted-foreground">
          {dateTimeFormat.format(new Date(notification.created_at))}
        </span>
      </span>
      {link ? <ChevronRight aria-hidden="true" className="mt-1 size-5 shrink-0 text-muted-foreground" /> : null}
    </>
  );
  const layout = cn(
    "flex w-full items-start gap-3 rounded-xl border p-4 text-left transition-[background-color,border-color,transform] duration-200 ease-out hover:border-input hover:bg-accent/40 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none motion-safe:active:scale-99",
    read ? "border-border bg-transparent" : "border-border bg-card",
  );

  return (
    <li>
      {link ? (
        // La lecture part en file : la navigation n'attend jamais le réseau.
        <Link href={link} onClick={onOpen} className={layout}>
          {content}
        </Link>
      ) : (
        // Sans lien : la ligne marque la notification comme lue (elle reste en place, le focus aussi).
        <button type="button" onClick={onOpen} className={cn(layout, "min-h-11")}>
          {content}
          {read ? null : <span className="sr-only">Marquer comme lue</span>}
        </button>
      )}
    </li>
  );
}
