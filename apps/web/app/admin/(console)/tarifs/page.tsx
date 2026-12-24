import type { Metadata } from "next";

import { SettingsPage, SettingsView } from "@/components/admin/settings-page";
import { fetchTravelFees } from "@/lib/admin/catalog-server";
import { requirePlatform } from "@/lib/admin/guard";

import { FeeForm } from "./fee-form";

// A40 : frais de déplacement (docs/web/pages-admin.md, F13 B). Lecture de la version en vigueur, puis nouvelle version.

const TITLE = "Frais de déplacement";
export const metadata: Metadata = { title: TITLE };

async function FeesView() {
  const session = await requirePlatform("admin:pricing.manage");
  const current = await fetchTravelFees(session.accessToken);
  return (
    <SettingsView title={TITLE} current={current}>
      {current ? <FeeForm key={current.version} current={current} /> : null}
    </SettingsView>
  );
}

export default function FeesPage() {
  return (
    <SettingsPage title={TITLE} permission="admin:pricing.manage">
      <FeesView />
    </SettingsPage>
  );
}
