import type { Metadata } from "next";

import { AccountPage } from "@/components/account/account-page";
import { ADMIN_SECURITY } from "@/lib/admin/platform";

// P12 : mon compte, espace d'administration (page commune, components/account/).

export const metadata: Metadata = { title: "Mon compte" };

export default function Page() {
  return <AccountPage secondFactorHref={ADMIN_SECURITY} />;
}
