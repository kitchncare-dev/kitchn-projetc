"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckCheck, Trash2 } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { RowList, rowLinkClass } from "@/components/ui/row-list";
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
  NOTIFICATIONS_DELETE_ALL_KIND,
  NOTIFICATIONS_READ_ALL_KIND,
  NOTIFICATION_DELETE_KIND,
  NOTIFICATION_READ_KIND,
  isDeleted,
  isRead,
  pendingDeletions,
  pendingReads,
  unreadShown,
  type DeleteAllVariables,
  type DeleteVariables,
  type ReadAllVariables,
  type ReadVariables,
} from "@/lib/customer/notifications-outbox";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { enqueue } from "@/lib/offline/outbox";
import { keepUnits } from "@/lib/text-format";
import { cn } from "@/lib/utils";

// Liste P13 (espaces restaurateur et technicien) branchée sur le cache client (ADR 0013) : premier affichage rendu par le serveur, puis cache
// persistant, relu en arrière-plan. Une lecture (une notification, ou toutes) est appliquée tout de suite et
// mise en file : elle part dès que le réseau le permet, sans bloquer l'ouverture du lien. Une suppression aussi :
// la notification disparaît tout de suite ; la base l'efface pour de bon deux jours plus tard (F12).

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
  const deletions = pendingDeletions(outbox, fetchedAt);
  const unread = unreadShown(serverUnread, pending, fetchedAt);
  const shown = items
    .map((item) => ({ item, read: isRead(item, pending, fetchedAt) }))
    .filter(({ item, read }) => !isDeleted(item, read, deletions, fetchedAt));
  const readShown = shown.some(({ read }) => read);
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

  function remove(notification: Notification) {
    void enqueue<DeleteVariables>({
      kind: NOTIFICATION_DELETE_KIND,
      ownerId,
      variables: { notificationId: notification.id },
      fileIds: [],
      label: `Suppression : ${notification.title}`,
    });
    toast({ title: "Notification supprimée." });
  }

  function removeAll(readOnly: boolean) {
    void enqueue<DeleteAllVariables>({
      kind: NOTIFICATIONS_DELETE_ALL_KIND,
      ownerId,
      variables: { at: Date.now(), readOnly },
      fileIds: [],
      label: readOnly ? "Notifications lues supprimées" : "Notifications supprimées",
    });
    toast({
      title: readOnly ? "Les notifications lues sont supprimées." : "Toutes les notifications sont supprimées.",
    });
  }

  return (
    <>
      {stale ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : notifications du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}

      {shown.length === 0 ? (
        <EmptyState
          title={unreadOnly ? "Tout est lu" : "Aucune notification pour l’instant"}
          action={
            <Link
              href={unreadOnly ? space.basePath : space.emptyAction.href}
              className={buttonVariants({ variant: "outline" })}
            >
              {unreadOnly ? "Voir toutes les notifications" : space.emptyAction.label}
            </Link>
          }
        >
          {unreadOnly ? "Vous avez pris connaissance de toutes vos notifications." : space.emptyText}
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-muted-foreground" aria-live="polite">
              {unread > 0 ? `${unread} non lue${unread > 1 ? "s" : ""}` : "Tout est lu"}
              {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
            </p>
            <div className="flex flex-wrap gap-1">
              {unread > 0 ? (
                <Button variant="secondary" onPress={markAllRead}>
                  <CheckCheck aria-hidden="true" />
                  Tout marquer comme lu
                </Button>
              ) : null}
              {/* Hors du filtre « Non lues » : on vide les lues, ou tout si tout est lu. */}
              {!unreadOnly && readShown ? (
                <Button variant="ghost" onPress={() => removeAll(unread > 0)}>
                  <Trash2 aria-hidden="true" />
                  {unread > 0 ? "Supprimer les lues" : "Tout supprimer"}
                </Button>
              ) : null}
            </div>
          </div>
          <RowList>
            {shown.map(({ item, read }) => (
              <NotificationRow
                key={item.id}
                notification={item}
                read={read}
                onOpen={() => markRead(item)}
                onDelete={() => remove(item)}
              />
            ))}
          </RowList>
        </>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link
              href={listHref(space.basePath, unreadOnly, page - 1)}
              className={buttonVariants({ variant: "outline" })}
            >
              Plus récentes
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link
              href={listHref(space.basePath, unreadOnly, page + 1)}
              className={buttonVariants({ variant: "outline" })}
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
  onDelete,
}: {
  notification: Notification;
  read: boolean;
  onOpen: () => void;
  onDelete: () => void;
}) {
  const link = safeInternalLink(notification.link);
  const content = (
    <>
      <span className="flex h-[1lh] w-2.5 shrink-0 items-center">
        {read ? null : <span aria-hidden="true" className="size-2.5 rounded-full bg-info" />}
      </span>
      <span className="grid min-w-0 flex-1 gap-0.5 md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-6">
        <span className={cn("leading-snug text-pretty", !read && "font-semibold")}>
          {read ? null : <span className="sr-only">Non lue : </span>}
          {notification.title}
        </span>
        <span className="order-last text-sm text-muted-foreground md:order-none">
          {dateTimeFormat.format(new Date(notification.created_at))}
        </span>
        <span className="max-w-prose text-sm text-muted-foreground">{keepUnits(notification.body)}</span>
      </span>
    </>
  );
  const layout = cn(rowLinkClass, "min-w-0 flex-1 items-start sm:items-start");

  return (
    <li className="flex items-start">
      {link ? (
        // La lecture part en file : la navigation n'attend jamais le réseau.
        <Link href={link} onClick={onOpen} className={layout}>
          {content}
        </Link>
      ) : (
        // Sans lien : la ligne marque la notification comme lue (elle reste en place, le focus aussi).
        <button type="button" onClick={onOpen} className={layout}>
          {content}
          {read ? null : <span className="sr-only">Marquer comme lue</span>}
        </button>
      )}
      <Button
        variant="ghost"
        size="icon"
        className="mt-1.5 mr-1 text-muted-foreground sm:mr-0"
        aria-label={`Supprimer la notification : ${notification.title}`}
        onPress={onDelete}
      >
        <Trash2 aria-hidden="true" />
      </Button>
    </li>
  );
}
