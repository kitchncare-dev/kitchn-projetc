import type { Metadata } from "next";

import { SettingsForm } from "@/components/admin/settings-form";
import { SettingsPage, VersionHeader } from "@/components/admin/settings-page";
import { requirePlatform } from "@/lib/admin/guard";
import type { SettingGroup } from "@/lib/admin/settings";
import { updateDispatchSettings } from "@/lib/admin/settings-actions";
import { fetchDispatchSettings } from "@/lib/admin/settings-server";

// A41 : diffusion des demandes (docs/web/pages-admin.md, F14) : zones, vagues, relance plus chère, commission, arrivée sur place.

export const metadata: Metadata = { title: "Diffusion" };

const GROUPS: SettingGroup[] = [
  {
    title: "Zones",
    help: "Distance du technicien à l'établissement. Au-delà de la zone B : zone C.",
    fields: [
      { key: "zone_a_km", label: "Zone A", unit: "km" },
      { key: "zone_b_km", label: "Zone B", unit: "km" },
    ],
  },
  {
    title: "Durée d'une vague",
    help: "Chaque vague dure au moins 10 minutes, même sans technicien disponible : d'autres peuvent passer en ligne entre-temps.",
    fields: [
      { key: "urgent_wave_minutes", label: "Urgente", unit: "min" },
      { key: "normal_wave_minutes", label: "Normale", unit: "min" },
      { key: "scheduled_wave_minutes", label: "Planifiée", unit: "min" },
    ],
  },
  {
    title: "Demande planifiée",
    help: "La recherche vise à finir ce nombre d'heures avant le créneau.",
    fields: [{ key: "scheduled_cutoff_hours", label: "Fin de recherche", unit: "h avant" }],
  },
  {
    title: "Relance plus chère",
    help: "Hausse proposée au restaurateur quand une urgence ne trouve personne en zones A et B.",
    fields: [{ key: "price_increase_percent", label: "Hausse", unit: "%" }],
  },
  {
    title: "Commission sur le déplacement",
    help: "Part retenue par la plateforme sur les frais de déplacement. Le technicien voit le montant qu'il perçoit, commission déduite.",
    fields: [{ key: "travel_fee_commission_percent", label: "Commission", unit: "%" }],
  },
  {
    title: "Arrivée sur place",
    help: "Le technicien est considéré arrivé après cette durée dans ce rayon autour de l'établissement.",
    fields: [
      { key: "arrival_radius_m", label: "Rayon", unit: "m" },
      { key: "arrival_minutes", label: "Durée", unit: "min" },
    ],
  },
];

async function DispatchView() {
  const session = await requirePlatform("admin:dispatch.manage");
  const current = await fetchDispatchSettings(session.accessToken);
  if (!current) return <p className="text-muted-foreground">Paramètres indisponibles. Rechargez la page dans un instant.</p>;
  return (
    <div className="flex flex-col gap-8">
      <VersionHeader version={current.version} createdAt={current.created_at} />
      <SettingsForm
        key={current.version}
        groups={GROUPS}
        current={current}
        save={updateDispatchSettings}
        notice="L'enregistrement crée une nouvelle version. Elle s'applique aux vagues lancées ensuite, y compris pour les demandes en cours de diffusion."
      />
    </div>
  );
}

export default function DispatchPage() {
  return (
    <SettingsPage title="Diffusion" permission="admin:dispatch.manage">
      <DispatchView />
    </SettingsPage>
  );
}
