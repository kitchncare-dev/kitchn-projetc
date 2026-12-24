import { Suspense } from "react";

import { Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { TabLinks } from "@/components/ui/tab-links";
import { parsePage } from "@/lib/customer/notifications";
import { fetchNotificationsPage } from "@/lib/customer/notifications-server";
import { getSessionContext } from "@/lib/session/context";

import { NotificationsList, type NotificationsSpace } from "./notifications-list";

// P13 : centre de notifications (docs/web/pages-communes.md, F12), commun aux espaces. Premier affichage
// rendu ici, puis la liste vit dans le cache client (ADR 0013) : lisible hors ligne ; ouvrir une notification
// la marque comme lue, même hors ligne (lecture en file).

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

async function Notifications({
  searchParams,
  space,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  space: NotificationsSpace;
}) {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà redirigé

  const params = await searchParams;
  const unreadOnly = first(params["non-lues"]) === "1";
  const page = parsePage(first(params.page));
  const initial = await fetchNotificationsPage(session.accessToken, unreadOnly, page);
  if (!initial) return null; // session perdue : proxy.ts redirige à la prochaine navigation

  const filters = [
    { unreadOnly: false, label: "Toutes", href: space.basePath },
    { unreadOnly: true, label: "Non lues", href: `${space.basePath}?non-lues=1` },
  ];

  return (
    <>
      <Fronton
        title="Notifications"
        tabs={
          <TabLinks
            label="Filtrer les notifications"
            items={filters.map((filter) => ({
              key: filter.href,
              label: filter.label,
              href: filter.href,
              current: filter.unreadOnly === unreadOnly,
            }))}
          />
        }
      />
      <PageBody className="gap-5">
        <NotificationsList
          key={`${unreadOnly}:${page}`}
          ownerId={session.me.id}
          unreadOnly={unreadOnly}
          page={page}
          initial={initial}
          space={space}
        />
      </PageBody>
    </>
  );
}

export function NotificationsPage({
  searchParams,
  space,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  space: NotificationsSpace;
}) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Notifications" tabs />}>
        <Notifications searchParams={searchParams} space={space} />
      </Suspense>
    </main>
  );
}
