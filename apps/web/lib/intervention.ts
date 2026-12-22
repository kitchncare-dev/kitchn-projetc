// Intervention (F16) : types et libellés communs au technicien (T13) et au restaurateur (R03).
// L'API décide de tout (démarrage, actions permises, clôture) ; rien n'est déduit ici.

export type PhotoKind = "BEFORE" | "AFTER";

export type InterventionPhoto = {
  id: string;
  kind: PhotoKind;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  /** Effacée 7 jours après la clôture de la demande (ADR 0025) */
  expired: boolean;
  created_at: string;
};

export type ReplacedPart = { label: string; reference: string | null; quantity: number };

export type Intervention = {
  id: string;
  service_request_id: string;
  assignment_id: string;
  quote_id: string;
  quote_version: number;
  scheduled: boolean;
  status: "STARTED" | "COMPLETED";
  started_at: string;
  completed_at: string | null;
  work_done: string | null;
  back_in_service: boolean | null;
  remark: string | null;
  replaced_parts: ReplacedPart[];
  photos: InterventionPhoto[];
  /** Technicien affecté : save_report, add_photo, remove_photo, complete. */
  allowed_actions: string[];
  created_at: string;
  updated_at: string;
};

export type ReportInput = {
  work_done: string;
  back_in_service: boolean;
  remark?: string;
  replaced_parts: { label: string; reference?: string; quantity: number }[];
};

export const PHOTO_KIND_LABEL: Record<PhotoKind, string> = { BEFORE: "Avant", AFTER: "Après" };

/** Quantité affichée à la française (« 1,5 »). */
export const quantityText = (quantity: number) => String(quantity).replace(".", ",");
