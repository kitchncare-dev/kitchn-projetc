import type { Metadata } from "next";

import { AccountPage } from "@/components/account/account-page";

// P12 : mon compte, espace restaurateur (page commune, components/account/).

export const metadata: Metadata = { title: "Mon compte" };

export default function Page() {
  return <AccountPage />;
}
