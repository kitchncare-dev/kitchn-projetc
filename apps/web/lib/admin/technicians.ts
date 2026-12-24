// Rubrique techniciens de l'administration (A20 à A22, F10, F11). Types et libellés partagés.

import type { StatusTone } from "@/components/ui/status";
import type { Coverage } from "@/lib/technician/coverage";

export const VERIFICATION_STATUSES = ["SUBMITTED", "IN_REVIEW", "CHANGES_REQUESTED", "ACCEPTED", "REFUSED", "SUSPENDED", "DRAFT"] as const;

export const VERIFICATION_LABEL: Record<string, string> = {
  DRAFT: "Brouillon",
  SUBMITTED: "À instruire",
  IN_REVIEW: "En instruction",
  CHANGES_REQUESTED: "Compléments demandés",
  ACCEPTED: "Accepté",
  REFUSED: "Refusé",
  SUSPENDED: "Suspendu",
};

/** Voyant du statut, vu par l'administration : « à instruire » attend une action d'ici. */
export const VERIFICATION_TONE: Record<string, StatusTone> = {
  DRAFT: "off",
  SUBMITTED: "todo",
  IN_REVIEW: "progress",
  CHANGES_REQUESTED: "wait",
  ACCEPTED: "done",
  REFUSED: "problem",
  SUSPENDED: "problem",
};

/** Filtre de la liste : libellé court du statut. */
export const FILTER_LABEL: Record<string, string> = {
  SUBMITTED: "À instruire",
  IN_REVIEW: "En instruction",
  CHANGES_REQUESTED: "Compléments",
  ACCEPTED: "Acceptés",
  REFUSED: "Refusés",
  SUSPENDED: "Suspendus",
  DRAFT: "Brouillons",
};

export const COMPLIANCE_LABEL: Record<string, string> = {
  OK: "Justificatifs valables",
  EXPIRING_SOON: "Justificatif bientôt expiré",
  GRACE_PERIOD: "Justificatif expiré, délai de grâce",
  BLOCKED: "Bloqué : justificatif expiré",
  MISSING_DOCUMENTS: "Justificatif manquant",
};

export const COMPLIANCE_TONE: Record<string, StatusTone> = {
  OK: "done",
  EXPIRING_SOON: "wait",
  GRACE_PERIOD: "problem",
  BLOCKED: "problem",
  MISSING_DOCUMENTS: "problem",
};

export const DOCUMENT_STATUS_TONE: Record<string, StatusTone> = { PENDING: "todo", ACCEPTED: "done", REJECTED: "problem" };

export const DOCUMENT_STATUS_LABEL: Record<string, string> = {
  PENDING: "À vérifier",
  ACCEPTED: "Accepté",
  REJECTED: "Refusé",
};

export const STRUCTURE_LABEL: Record<string, string> = {
  INDEPENDENT: "Indépendant",
  COMPANY: "Société",
  CHR: "Service technique d'un CHR",
};

export type TechnicianUser = { id: string; email: string; first_name: string; last_name: string };

export type TechnicianSummary = {
  id: string;
  user: TechnicianUser;
  legal_name: string;
  siret: string | null;
  technician_structure: string;
  verification_status: string;
  compliance_status: string;
  submitted_at: string | null;
  created_at: string;
};

export type AdminTechnicianDocument = {
  id: string;
  document_type: string;
  document_type_label: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  expires_on: string | null;
  is_expired: boolean;
  expires_soon: boolean;
  status: string;
  rejection_reason: string | null;
  reviewed_at: string | null;
  archived_at: string | null;
  created_at: string;
  allowed_actions: string[];
};

export type AdminTechnicianProfile = {
  id: string;
  user: TechnicianUser;
  organization: {
    id: string;
    technician_structure: string;
    legal_name: string;
    trade_name: string | null;
    siret: string | null;
    legal_form: string | null;
    address_line1: string | null;
    address_line2: string | null;
    postal_code: string | null;
    city: string | null;
    status: string;
  };
  bio: string | null;
  phone: string | null;
  verification_status: string;
  submitted_at: string | null;
  decided_at: string | null;
  decision_reason: string | null;
  documents: AdminTechnicianDocument[];
  missing_requirements: { field: string; message: string }[];
  compliance: { status: string; deadline: string | null; document_types: string[]; can_operate: boolean };
  allowed_actions: string[];
  verifications: { from_status: string; to_status: string; reason: string | null; actor_user_id: string | null; created_at: string }[];
  created_at: string;
};

export type AdminCoverage = Coverage;

export type DocumentTypeRow = {
  id: string;
  code: string;
  label: string;
  description: string | null;
  is_required: boolean;
  requires_expiry: boolean;
  is_active: boolean;
  position: number;
};

/** Décisions sur un dossier ; `reason` : motif obligatoire (envoyé au technicien), facultatif ou absent. */
export const DECISIONS: Record<string, { label: string; done: string; reason: "required" | "optional" | "none" }> = {
  start_review: { label: "Commencer l'instruction", done: "Instruction commencée", reason: "none" },
  accept: { label: "Accepter", done: "Dossier accepté", reason: "optional" },
  request_changes: { label: "Demander un complément", done: "Complément demandé", reason: "required" },
  refuse: { label: "Refuser", done: "Dossier refusé", reason: "required" },
  suspend: { label: "Suspendre", done: "Technicien suspendu", reason: "required" },
  reinstate: { label: "Réintégrer", done: "Technicien réintégré", reason: "required" },
};

export type DocumentTypeInput = {
  label: string;
  description: string;
  is_required: boolean;
  requires_expiry: boolean;
  is_active: boolean;
};
