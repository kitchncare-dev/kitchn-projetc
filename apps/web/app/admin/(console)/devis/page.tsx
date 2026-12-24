import type { Metadata } from "next";

import { SettingsForm } from "@/components/admin/settings-form";
import { SettingsPage, SettingsView } from "@/components/admin/settings-page";
import { requirePlatform } from "@/lib/admin/guard";
import type { SettingGroup } from "@/lib/admin/settings";
import { updateQuoteSettings } from "@/lib/admin/settings-actions";
import { fetchQuoteSettings } from "@/lib/admin/settings-server";

// A42 : délais des devis (docs/web/pages-admin.md, F15).

export const metadata: Metadata = { title: "Délais des devis" };

const GROUPS: SettingGroup[] = [
  {
    title: "Délais du restaurateur",
    fields: [
      { key: "decision_minutes", label: "Choix après l'envoi du devis", unit: "min" },
      { key: "scheduling_hours", label: "Choix d'un créneau ou refus", unit: "h" },
    ],
  },
];

async function QuoteSettingsView() {
  const session = await requirePlatform("admin:quote.manage");
  const current = await fetchQuoteSettings(session.accessToken);
  return (
    <SettingsView title="Délais des devis" current={current}>
      {current ? (
        <SettingsForm
          key={current.version}
          groups={GROUPS}
          current={current}
          save={updateQuoteSettings}
          notice="L'enregistrement crée une nouvelle version. Elle s'applique aux délais qui commencent ensuite ; ceux déjà en cours ne changent pas."
        />
      ) : null}
    </SettingsView>
  );
}

export default function QuoteSettingsPage() {
  return (
    <SettingsPage title="Délais des devis" permission="admin:quote.manage">
      <QuoteSettingsView />
    </SettingsPage>
  );
}
