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
  /** Accès des membres à un établissement */
  EstablishmentMembersUpdated: 'establishment.members_updated',
} as const;

export type AuditActionCode = (typeof AuditAction)[keyof typeof AuditAction];

/** Types de ressources du journal (resource_type). */
export const AuditResource = {
  User: 'user',
  Role: 'role',
  Organization: 'organization',
  Invitation: 'organization_invitation',
  Establishment: 'establishment',
} as const;

export type AuditResourceType =
  (typeof AuditResource)[keyof typeof AuditResource];
