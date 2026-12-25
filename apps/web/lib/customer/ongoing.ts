// Interventions en cours du restaurateur (accueil R00) : types, libellés et clé de cache partagés entre le serveur
// et le navigateur. L'étape et l'ordre viennent de l'API ; rien n'est décidé ici.

export type OngoingStep =
  | "TECHNICIAN_FOUND"
  | "ON_THE_WAY"
  | "ON_SITE"
  | "DIAGNOSED"
  | "QUOTE_TO_DECIDE"
  | "SLOT_TO_CHOOSE"
  | "AWAITING_TECHNICIAN"
  | "REPAIR_ACCEPTED"
  | "REPAIRING"
  | "REPAIR_TO_START";

export type OngoingIntervention = {
  service_request_id: string;
  step: OngoingStep;
  action_required: boolean;
  expected_arrival_at: string | null;
  deadline: string | null;
  equipment_name: string;
  establishment_name: string;
  technician: { first_name: string; last_name: string };
};

export type OngoingPage = { items: OngoingIntervention[]; fetchedAt: number };

export const ONGOING_BFF_PATH = "/bff/interventions-en-cours";
export const ONGOING_KEY = "ongoing-interventions";
export const ongoingKey = (ownerId: string) => [ONGOING_KEY, ownerId] as const;

export const STEP_LABEL: Record<OngoingStep, string> = {
  TECHNICIAN_FOUND: "Technicien trouvé",
  ON_THE_WAY: "Technicien en route",
  ON_SITE: "Technicien sur place",
  DIAGNOSED: "Diagnostic envoyé",
  QUOTE_TO_DECIDE: "Devis à valider",
  SLOT_TO_CHOOSE: "Créneau à choisir",
  AWAITING_TECHNICIAN: "En attente du technicien",
  REPAIR_ACCEPTED: "Devis accepté",
  REPAIRING: "Réparation en cours",
  REPAIR_TO_START: "Réparation à démarrer",
};
