import type { Metadata } from "next";

import { NotificationsPage } from "@/components/notifications/notifications-page";

// P13 : centre de notifications de l'espace technicien (docs/web/pages-communes.md, F12).

export const metadata: Metadata = { title: "Notifications" };

export default function Page({ searchParams }: PageProps<"/technicien/notifications">) {
  return (
    <NotificationsPage
      searchParams={searchParams}
      space={{
        basePath: "/technicien/notifications",
        emptyText:
          "Vous serez prévenu ici des nouvelles propositions de mission, des décisions sur vos devis et de l'état de votre dossier.",
        emptyAction: { href: "/technicien/propositions", label: "Voir les propositions" },
      }}
    />
  );
}
