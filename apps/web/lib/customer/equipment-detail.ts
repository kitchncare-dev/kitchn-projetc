// Fiche d'un équipement (R12, F08, F09) : types renvoyés par l'API et libellés. L'API décide des actions permises.

import type { ThermalClass } from "@/lib/customer/equipment";
import type { PlateDetail } from "@/lib/plate/plate-merge";

export type EquipmentDetail = {
  id: string;
  establishment: { id: string; name: string };
  library: { id: string; name: string };
  display_name: string;
  name: string | null;
  thermal_class: ThermalClass;
  equipment_type: { id: string; name: string; category_name: string } | null;
  custom_type_name: string | null;
  brand: { id: string; name: string } | null;
  custom_brand_name: string | null;
  model: string | null;
  serial_number: string | null;
  purchase_date: string | null;
  warranty_status: "YES" | "NO" | "UNKNOWN";
  warranty_end_date: string | null;
  power_kw: number | null;
  description: string | null;
  location_in_establishment: string | null;
  attributes: Record<string, unknown>;
  /** Absentes tant que l'API n'est pas à jour. */
  plate_details?: PlateDetail[];
  archived_at: string | null;
  version: number;
  allowed_actions: string[];
  created_at: string;
};

export const DOCUMENT_KINDS = ["PHOTO", "SERIAL_PLATE", "WARRANTY", "INVOICE", "MANUAL", "OTHER"] as const;
export type DocumentKind = (typeof DOCUMENT_KINDS)[number];
export const DOCUMENT_KIND_LABEL: Record<DocumentKind, string> = {
  PHOTO: "Photo",
  SERIAL_PLATE: "Plaque signalétique",
  WARRANTY: "Garantie",
  INVOICE: "Facture",
  MANUAL: "Notice",
  OTHER: "Autre",
};

export type EquipmentDocument = {
  id: string;
  kind: DocumentKind;
  title: string | null;
  original_name: string;
  mime_type: string;
  created_at: string;
};

export const HISTORY_KINDS = ["BREAKDOWN", "REPAIR", "MAINTENANCE", "PART_REPLACEMENT", "OTHER"] as const;
export type HistoryKind = (typeof HISTORY_KINDS)[number];
export const HISTORY_KIND_LABEL: Record<HistoryKind, string> = {
  BREAKDOWN: "Panne",
  REPAIR: "Réparation",
  MAINTENANCE: "Entretien",
  PART_REPLACEMENT: "Pièce remplacée",
  OTHER: "Autre",
};

export type HistoryEntry = {
  id: string;
  source: "DECLARED" | "VERIFIED";
  kind: HistoryKind;
  occurred_on: string | null;
  description: string;
  replaced_parts: string | null;
  withdrawn_at: string | null;
  withdrawal_reason: string | null;
  created_at: string;
  allowed_actions: string[];
};

export type EquipmentEvent = { id: string; event_type: string; occurred_at: string };

export const EVENT_LABEL: Record<string, string> = {
  CREATED: "Ajouté",
  UPDATED: "Modifié",
  MOVED: "Déplacé",
  ARCHIVED: "Archivé",
  RESTORED: "Restauré",
  DOCUMENT_ADDED: "Document ajouté",
  DOCUMENT_ARCHIVED: "Document retiré",
  HISTORY_ENTRY_ADDED: "Historique complété",
  HISTORY_ENTRY_WITHDRAWN: "Entrée d'historique retirée",
};

export const EQUIPMENT_TABS = [
  { value: "infos", label: "Infos" },
  { value: "documents", label: "Documents" },
  { value: "historique", label: "Historique" },
  { value: "journal", label: "Journal" },
] as const;
export type EquipmentTab = (typeof EQUIPMENT_TABS)[number]["value"];

export function parseTab(value: string | undefined): EquipmentTab {
  return EQUIPMENT_TABS.find((tab) => tab.value === value)?.value ?? "infos";
}

/** Champs modifiables depuis la fiche ; une valeur vide efface le champ (null). */
export type EquipmentEditInput = {
  name: string;
  brand: string;
  /** Marque du catalogue ; `null` : marque saisie librement. */
  brand_id: string | null;
  power_kw: string;
  model: string;
  serial_number: string;
  location_in_establishment: string;
  description: string;
  plate_details: PlateDetail[];
};
