import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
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
    <div className="flex flex-col gap-6">
      <nav aria-label="Filtrer les notifications">
        <ul className="flex flex-wrap gap-2">
          {filters.map((filter) => {
            const current = filter.unreadOnly === unreadOnly;
            return (
              <li key={filter.label}>
                <Link
                  href={filter.href}
                  aria-current={current ? "page" : undefined}
                  className={buttonVariants({
                    variant: current ? "default" : "outline",
                    size: "lg",
                    className: "min-h-11 px-3",
                  })}
                >
                  {filter.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <NotificationsList
        key={`${unreadOnly}:${page}`}
        ownerId={session.me.id}
        unreadOnly={unreadOnly}
        page={page}
        initial={initial}
        space={space}
      />
    </div>
  );
}

function NotificationsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-11 w-1/2 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
    </div>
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
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-3xl">
        <h1 className="text-3xl font-semibold tracking-tight">Notifications</h1>
        <div className="mt-8">
          <Suspense fallback={<NotificationsSkeleton />}>
            <Notifications searchParams={searchParams} space={space} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
