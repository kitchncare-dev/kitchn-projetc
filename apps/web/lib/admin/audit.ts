// Journal d'audit de l'administration (A15, F05). Libellés des actions et ressources écrites par l'API
// (apps/api/src/modules/audit/audit-actions.ts) ; une action inconnue s'affiche par son code.

export type AuditLog = {
  id: string;
  actor_user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  organization_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  request_id: string | null;
  created_at: string;
};

export const AUDIT_ACTION_LABEL: Record<string, string> = {
  "auth.admin_login": "Connexion à l'administration",
  "auth.login_failed": "Échec de connexion",
  "auth.mfa_enabled": "Second facteur activé",
  "auth.mfa_failed": "Code du second facteur refusé",
  "auth.mfa_recovered": "Second facteur réinitialisé (phrase de secours)",
  "user.suspended": "Compte suspendu",
  "user.reactivated": "Compte réactivé",
  "organization.suspended": "Organisation suspendue",
  "organization.reactivated": "Organisation réactivée",
  "equipment_category.created": "Catégorie ajoutée",
  "equipment_category.updated": "Catégorie modifiée",
  "equipment_type.created": "Type d'équipement ajouté",
  "equipment_type.updated": "Type d'équipement modifié",
  "equipment_type.attributes_updated": "Caractéristiques d'un type modifiées",
  "attribute_definition.created": "Caractéristique ajoutée",
  "attribute_definition.updated": "Caractéristique modifiée",
  "equipment_brand.created": "Marque ajoutée",
  "equipment_brand.updated": "Marque modifiée",
  "equipment_brand.equipment_types_updated": "Types d'une marque modifiés",
  "equipment.moved": "Équipement déplacé",
  "equipment.archived": "Équipement archivé",
  "equipment.restored": "Équipement restauré",
  "technician.review_started": "Instruction d'un dossier commencée",
  "technician.changes_requested": "Complément demandé à un technicien",
  "technician.accepted": "Technicien accepté",
  "technician.refused": "Technicien refusé",
  "technician.suspended": "Technicien suspendu",
  "technician.reinstated": "Technicien réintégré",
  "technician_document.accepted": "Justificatif accepté",
  "technician_document.rejected": "Justificatif refusé",
  "technician_document_type.created": "Type de justificatif ajouté",
  "technician_document_type.updated": "Type de justificatif modifié",
  "travel_fee_settings.updated": "Frais de déplacement modifiés",
  "file.infected": "Fichier bloqué par l'antivirus",
  "dispatch_settings.updated": "Paramètres de diffusion modifiés",
  "appearance_settings.updated": "Palette du site modifiée",
  "assignment.created": "Demande affectée à un technicien",
  "assignment.arrived": "Arrivée du technicien sur place",
  "intervention.started": "Intervention commencée",
  "intervention.completed": "Intervention terminée",
  "quote.accepted": "Devis accepté (intervention immédiate)",
  "quote.slot_chosen": "Créneau choisi pour un devis",
  "quote.refused": "Devis refusé",
  "quote_settings.updated": "Délais des devis modifiés",
  "role.permissions_updated": "Permissions d'un rôle modifiées",
  "user_role.granted": "Rôle plateforme attribué",
  "user_role.revoked": "Rôle plateforme retiré",
  "organization_member.invited": "Membre invité",
  "organization_member.joined": "Invitation acceptée",
  "organization_member.role_changed": "Rôle d'un membre changé",
  "organization_member.revoked": "Membre retiré",
  "organization_member.permissions_updated": "Permissions d'un membre modifiées",
  "establishment.members_updated": "Accès à un établissement modifiés",
};

export const AUDIT_RESOURCE_LABEL: Record<string, string> = {
  user: "Compte",
  role: "Rôle",
  organization: "Organisation",
  organization_invitation: "Invitation",
  establishment: "Établissement",
  equipment_category: "Catégorie",
  equipment_type: "Type d'équipement",
  attribute_definition: "Caractéristique",
  equipment_brand: "Marque",
  equipment: "Équipement",
  technician_profile: "Dossier technicien",
  technician_document: "Justificatif",
  technician_document_type: "Type de justificatif",
  travel_fee_settings: "Frais de déplacement",
  file: "Fichier",
  dispatch_settings: "Diffusion",
  appearance_settings: "Apparence",
  assignment: "Affectation",
  intervention: "Intervention",
  quote: "Devis",
  quote_settings: "Délais des devis",
};

export const auditActionLabel = (action: string) => AUDIT_ACTION_LABEL[action] ?? action;
export const auditResourceLabel = (type: string) => AUDIT_RESOURCE_LABEL[type] ?? type;
