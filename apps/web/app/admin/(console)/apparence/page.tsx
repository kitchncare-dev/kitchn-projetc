import type { Metadata } from "next";

import { SettingsPage, SettingsView } from "@/components/admin/settings-page";
import { requirePlatform } from "@/lib/admin/guard";
import { fetchAppearance } from "@/lib/admin/settings-server";
import { DEFAULT_PALETTE, isPaletteId } from "@/lib/theme/palettes";

import { PalettePicker } from "./palette-picker";

// Apparence : palette de couleurs de tout le site, pour tous les visiteurs (kitchn-design, section 1).
// Chaque changement est une nouvelle version, enregistrée et tracée par l'API.

export const metadata: Metadata = { title: "Apparence" };

const PERMISSION = "admin:appearance.manage";

async function AppearanceView() {
  const session = await requirePlatform(PERMISSION);
  const current = await fetchAppearance(session.accessToken);
  return (
    <SettingsView title="Apparence" current={current}>
      {current ? (
        <PalettePicker key={current.version} saved={isPaletteId(current.palette) ? current.palette : DEFAULT_PALETTE} />
      ) : null}
    </SettingsView>
  );
}

export default function AppearancePage() {
  return (
    <SettingsPage title="Apparence" permission={PERMISSION}>
      <AppearanceView />
    </SettingsPage>
  );
}
