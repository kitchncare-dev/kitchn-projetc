import { Plate } from "@/components/ui/plate";
import { equipmentName, type EquipmentSnapshot } from "@/lib/technician/offers";

// Plaque de l'équipement en panne (aperçu avant acceptation, fiche complète dans la mission).

const FREQUENCY: Record<string, string> = {
  ONCE: "Une fois",
  SEVERAL: "Plusieurs fois",
  FREQUENT: "Souvent",
};

/** Déjà eu des problèmes ? « Ne sait pas » n'apprend rien au technicien : la case n'est pas affichée. */
const KNOWN_ISSUES: Record<string, string> = { YES: "Oui", NO: "Non" };

export function EquipmentFacts({ equipment }: { equipment: EquipmentSnapshot }) {
  const type = equipment.equipment_type?.name ?? equipment.custom_type_name ?? null;
  return (
    <Plate
      items={[
        type !== equipmentName(equipment) && { label: "Type", value: type },
        { label: "Famille", value: equipment.thermal_class === "HOT" ? "Chaud" : equipment.thermal_class === "COLD" ? "Froid" : null },
        { label: "Marque", value: equipment.brand?.name ?? equipment.custom_brand_name },
        { label: "Modèle", value: equipment.model },
        { label: "Puissance", value: equipment.power_kw ? `${String(equipment.power_kw).replace(".", ",")} kW` : null },
        { label: "Numéro de série", value: equipment.serial_number },
        { label: "Emplacement", value: equipment.location_in_establishment },
        { label: "Fréquence de la panne", value: equipment.issue_frequency ? FREQUENCY[equipment.issue_frequency] : null },
        {
          label: "Problèmes connus",
          value: equipment.known_issues ? KNOWN_ISSUES[equipment.known_issues] : null,
        },
      ]}
    />
  );
}
