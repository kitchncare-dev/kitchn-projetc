import { equipmentName, type EquipmentSnapshot } from "@/lib/technician/offers";

// Fiche de l'équipement en panne (aperçu avant acceptation, fiche complète dans la mission).

const FREQUENCY: Record<string, string> = {
  ONCE: "Une fois",
  SEVERAL: "Plusieurs fois",
  FREQUENT: "Souvent",
};

export function EquipmentFacts({ equipment }: { equipment: EquipmentSnapshot }) {
  const type = equipment.equipment_type?.name ?? equipment.custom_type_name ?? null;
  const brand = equipment.brand?.name ?? equipment.custom_brand_name ?? null;
  const rows: [string, string | null | undefined][] = [
    ["Type", type !== equipmentName(equipment) ? type : null],
    ["Famille", equipment.thermal_class === "HOT" ? "Chaud" : equipment.thermal_class === "COLD" ? "Froid" : null],
    ["Marque", brand],
    ["Modèle", equipment.model],
    ["Numéro de série", equipment.serial_number],
    ["Puissance", equipment.power_kw ? `${String(equipment.power_kw).replace(".", ",")} kW` : null],
    ["Emplacement", equipment.location_in_establishment],
    ["Fréquence de la panne", equipment.issue_frequency ? (FREQUENCY[equipment.issue_frequency] ?? null) : null],
    ["Problèmes connus", equipment.known_issues],
    ...(equipment.plate_details ?? []).map(({ label, value }): [string, string] => [label, value]),
  ];
  const shown = rows.filter((row): row is [string, string] => Boolean(row[1]));
  return (
    <div className="flex flex-col gap-3">
      <p className="text-xl font-semibold">{equipmentName(equipment)}</p>
      {shown.length > 0 ? (
        <dl className="divide-y divide-border border-y border-border">
          {shown.map(([label, value], index) => (
            <div key={index} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-6">
              <dt className="text-sm text-muted-foreground sm:w-48 sm:shrink-0">{label}</dt>
              <dd className="whitespace-pre-line">{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
    </div>
  );
}
