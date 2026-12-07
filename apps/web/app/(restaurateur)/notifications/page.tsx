import type { Metadata } from "next";

import { NotificationsPage } from "@/components/notifications/notifications-page";

// P13 : centre de notifications de l'espace restaurateur (docs/web/pages-communes.md, F12).

export const metadata: Metadata = { title: "Notifications" };

export default function Page({ searchParams }: PageProps<"/notifications">) {
  return (
    <NotificationsPage
      searchParams={searchParams}
      space={{
        basePath: "/notifications",
        emptyText:
          "Vous serez prévenu ici quand un technicien accepte une demande, propose un devis ou arrive sur place.",
        emptyAction: { href: "/demandes", label: "Voir mes demandes" },
      }}
    />
  );
}
