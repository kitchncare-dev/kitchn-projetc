import type { Metadata } from "next";

import { SettingsPage, VersionHeader } from "@/components/admin/settings-page";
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
  if (!current)
    return <p className="text-muted-foreground">Apparence indisponible. Rechargez la page dans un instant.</p>;
  return (
    <div className="flex flex-col gap-8">
      <VersionHeader version={current.version} createdAt={current.created_at} />
      <PalettePicker key={current.version} saved={isPaletteId(current.palette) ? current.palette : DEFAULT_PALETTE} />
    </div>
  );
}

export default function AppearancePage() {
  return (
    <SettingsPage title="Apparence" permission={PERMISSION}>
      <AppearanceView />
    </SettingsPage>
  );
}
