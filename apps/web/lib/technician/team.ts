// Équipe technicienne (R14) : types partagés entre la page, ses composants et les actions serveur.

export type TeamTechnician = {
  technician_profile_id: string;
  user_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone: string | null;
  role: "OWNER" | "MEMBER";
  verification_status: string;
  provisional_account: boolean;
  online: boolean;
  is_available: boolean;
  active_missions: number;
  allowed_actions: string[];
  created_at: string;
};

export type NewTeamTechnician = {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
};

/** Structures qui ont une équipe : un indépendant travaille seul. */
export const TEAM_STRUCTURES = ["COMPANY", "CHR"];
/** Permission de l'organisation qui ouvre la gestion de l'équipe (propriétaire). */
export const TEAM_MANAGE = "technician.manage";

/** Demande proposée à l'équipe, une par demande, avec les techniciens qui l'ont reçue. */
export type TeamOffer = {
  offer: {
    id: string;
    service_request_id: string;
    urgency: "URGENT" | "NORMAL" | "SCHEDULED";
    scheduled_for: string | null;
    description: string;
    equipment: { display_name?: string; equipment_type?: { name: string } | null; custom_type_name?: string | null };
    place: { city: string | null; postal_code: string | null };
  };
  recipients: {
    offer_id: string;
    technician_profile_id: string;
    first_name: string;
    last_name: string;
    online: boolean;
    distance_km: number | null;
    technician_fee_cents: number;
  }[];
};

/** Collègue vers qui réaffecter une mission. */
export type TeamTechnicianRef = {
  technician_profile_id: string;
  first_name: string;
  last_name: string;
  online: boolean;
};

/** Mission d'un technicien de l'équipe (champs utiles à la vue du propriétaire). */
export type TeamAssignment = {
  id: string;
  travel_started_at: string | null;
  arrival: { status: string };
  service_request: {
    id: string;
    urgency: "URGENT" | "NORMAL" | "SCHEDULED";
    scheduled_for: string | null;
    equipment: TeamOffer["offer"]["equipment"];
    place: { city: string | null; name?: string | null };
  };
  technician: TeamTechnicianRef;
  reassign_candidates: TeamTechnicianRef[];
};

/** Organisation qui a une équipe et personne qui la gère. */
export function managesTeam(organization: { permissions: string[]; technician_structure?: string | null }): boolean {
  return (
    organization.permissions.includes(TEAM_MANAGE) && TEAM_STRUCTURES.includes(organization.technician_structure ?? "")
  );
}
