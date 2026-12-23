/**
 * Actions écrites dans le journal d'audit (format « ressource.evenement », contrainte CHECK en base).
 * Liste obligatoire : docs/architecture/securite.md. Ajouter ici toute nouvelle action auditée.
 */
export const AuditAction = {
  /** Connexion réussie d'un compte ayant un rôle plateforme */
  AdminLogin: 'auth.admin_login',
  /** Échec de connexion sur un compte existant (mot de passe faux ou compte suspendu) */
  LoginFailed: 'auth.login_failed',
  /** Compte suspendu ou réactivé par l'administration (motif obligatoire) */
  UserSuspended: 'user.suspended',
  UserReactivated: 'user.reactivated',
  /** Organisation suspendue ou réactivée par l'administration (motif obligatoire) */
  OrganizationSuspended: 'organization.suspended',
  OrganizationReactivated: 'organization.reactivated',
  /** Second facteur (MFA TOTP) des comptes administrateurs */
  MfaEnabled: 'auth.mfa_enabled',
  MfaFailed: 'auth.mfa_failed',
  MfaRecovered: 'auth.mfa_recovered',
  /** Catalogue de référence (F07) */
  CategoryCreated: 'equipment_category.created',
  CategoryUpdated: 'equipment_category.updated',
  EquipmentTypeCreated: 'equipment_type.created',
  EquipmentTypeUpdated: 'equipment_type.updated',
  EquipmentTypeAttributesUpdated: 'equipment_type.attributes_updated',
  AttributeDefinitionCreated: 'attribute_definition.created',
  AttributeDefinitionUpdated: 'attribute_definition.updated',
  BrandCreated: 'equipment_brand.created',
  BrandUpdated: 'equipment_brand.updated',
  BrandTypesUpdated: 'equipment_brand.equipment_types_updated',
  /** Équipements (F08) : déplacement entre bibliothèques, archivage, restauration */
  EquipmentMoved: 'equipment.moved',
  EquipmentArchived: 'equipment.archived',
  EquipmentRestored: 'equipment.restored',
  /** Dossiers des techniciens (F10) : décisions de l'administration */
  TechnicianReviewStarted: 'technician.review_started',
  TechnicianChangesRequested: 'technician.changes_requested',
  TechnicianAccepted: 'technician.accepted',
  TechnicianRefused: 'technician.refused',
  TechnicianSuspended: 'technician.suspended',
  TechnicianReinstated: 'technician.reinstated',
  /** Équipe technicienne (R14) : technicien ajouté, nouveau mot de passe provisoire, technicien retiré */
  TeamTechnicianAdded: 'team_technician.added',
  TeamTechnicianPasswordReset: 'team_technician.password_reset',
  TeamTechnicianRemoved: 'team_technician.removed',
  /** Pièces détachées d'un service technique de CHR (F31) : publiée, modifiée, retirée */
  SparePartCreated: 'spare_part.created',
  SparePartUpdated: 'spare_part.updated',
  SparePartWithdrawn: 'spare_part.withdrawn',
  /** Import ou synchronisation des pièces (F31, R28) : réglages, jeton créé ou révoqué, pièces importées */
  SparePartImportSettingsUpdated: 'spare_part_integration.updated',
  SparePartSyncTokenCreated: 'spare_part_integration.token_created',
  SparePartSyncTokenRevoked: 'spare_part_integration.token_revoked',
  SparePartsImported: 'spare_part.imported',
  TechnicianDocumentAccepted: 'technician_document.accepted',
  TechnicianDocumentRejected: 'technician_document.rejected',
  TechnicianDocumentTypeCreated: 'technician_document_type.created',
  TechnicianDocumentTypeUpdated: 'technician_document_type.updated',
  /** Barème des frais de déplacement (F13 B) : nouvelle version */
  TravelFeeSettingsUpdated: 'travel_fee_settings.updated',
  /** Paramètres de la diffusion (F14) : nouvelle version */
  DispatchSettingsUpdated: 'dispatch_settings.updated',
  /** Apparence du site (palette) : nouvelle version */
  AppearanceSettingsUpdated: 'appearance_settings.updated',
  /** Affectation d'une demande au technicien qui l'accepte (F14) */
  AssignmentCreated: 'assignment.created',
  /** Mission confiée à un autre technicien de l'équipe avant son départ (R14) */
  AssignmentReassigned: 'assignment.reassigned',
  /** Arrivée sur place acquise : le déplacement est dû (F14, R01, R05) */
  AssignmentArrived: 'assignment.arrived',
  /** Fin anticipée d'une affectation (R24) : désistement, absence constatée, annulation du restaurateur */
  AssignmentEnded: 'assignment.ended',
  /** Devis (F15) : intervention immédiate acceptée, créneau choisi, refus */
  QuoteAccepted: 'quote.accepted',
  QuoteSlotChosen: 'quote.slot_chosen',
  QuoteRefused: 'quote.refused',
  /** Intervention (F16) : démarrée (prix du devis figé), terminée (demande clôturée) ; clôture avec le seul rapport */
  InterventionStarted: 'intervention.started',
  InterventionCompleted: 'intervention.completed',
  ServiceRequestClosed: 'service_request.closed',
  /** Délais des devis (F15) : nouvelle version */
  QuoteSettingsUpdated: 'quote_settings.updated',
  /** Ensemble des permissions d'un rôle modifié */
  RolePermissionsUpdated: 'role.permissions_updated',
  /** Rôle plateforme attribué ou retiré à un compte */
  UserRoleGranted: 'user_role.granted',
  UserRoleRevoked: 'user_role.revoked',
  /** Membres d'une organisation */
  MemberInvited: 'organization_member.invited',
  MemberJoined: 'organization_member.joined',
  MemberRoleChanged: 'organization_member.role_changed',
  MemberRevoked: 'organization_member.revoked',
  /** Permissions déléguées à un membre en plus de son rôle (F08) */
  MemberPermissionsUpdated: 'organization_member.permissions_updated',
  /** Accès des membres à un établissement */
  EstablishmentMembersUpdated: 'establishment.members_updated',
  /** Signalement d'avis traité par l'administration (F23) : avis conservé ou commentaire masqué */
  ReviewReportResolved: 'review_report.resolved',
  /** Fichier déposé jugé infecté par l'antivirus (ADR 0028), par le worker */
  FileInfected: 'file.infected',
} as const;

export type AuditActionCode = (typeof AuditAction)[keyof typeof AuditAction];

/** Types de ressources du journal (resource_type). */
export const AuditResource = {
  User: 'user',
  Role: 'role',
  Organization: 'organization',
  Invitation: 'organization_invitation',
  Establishment: 'establishment',
  Category: 'equipment_category',
  EquipmentType: 'equipment_type',
  AttributeDefinition: 'attribute_definition',
  Brand: 'equipment_brand',
  Equipment: 'equipment',
  TechnicianProfile: 'technician_profile',
  TechnicianDocument: 'technician_document',
  TechnicianDocumentType: 'technician_document_type',
  TravelFeeSettings: 'travel_fee_settings',
  DispatchSettings: 'dispatch_settings',
  AppearanceSettings: 'appearance_settings',
  Assignment: 'assignment',
  Quote: 'quote',
  QuoteSettings: 'quote_settings',
  Intervention: 'intervention',
  ReviewReport: 'review_report',
  SparePart: 'spare_part',
  SparePartIntegration: 'spare_part_integration',
  File: 'file',
} as const;

export type AuditResourceType =
  (typeof AuditResource)[keyof typeof AuditResource];
