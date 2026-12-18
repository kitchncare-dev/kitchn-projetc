// Rubriques utilisateurs et organisations de l'administration (A10 à A13, F03, F06). Types et libellés partagés.

export const ACCOUNT_STATUSES = ["ACTIVE", "SUSPENDED"] as const;
export const ORGANIZATION_TYPES = ["CUSTOMER", "TECHNICIAN"] as const;

export const ACCOUNT_STATUS_LABEL: Record<string, string> = { ACTIVE: "Actif", SUSPENDED: "Suspendu" };
export const STATUS_FILTER_LABEL: Record<string, string> = { ACTIVE: "Actifs", SUSPENDED: "Suspendus" };
export const ORGANIZATION_STATUS_LABEL: Record<string, string> = { ACTIVE: "Active", SUSPENDED: "Suspendue" };
export const ORGANIZATION_STATUS_FILTER_LABEL: Record<string, string> = { ACTIVE: "Actives", SUSPENDED: "Suspendues" };
export const ORGANIZATION_TYPE_LABEL: Record<string, string> = { CUSTOMER: "Restaurateur", TECHNICIAN: "Technicien" };
export const ORGANIZATION_TYPE_FILTER_LABEL: Record<string, string> = { CUSTOMER: "Restaurateurs", TECHNICIAN: "Techniciens" };
export const DEVICE_LABEL: Record<string, string> = { WEB: "Navigateur", IOS: "iPhone", ANDROID: "Android" };

export type AdminUser = {
  id: string;
  email: string;
  email_verified: boolean;
  first_name: string;
  last_name: string;
  phone: string | null;
  status: string;
  created_at: string;
  suspended_at: string | null;
  suspension_reason: string | null;
  /** Dernière connexion ou dernier renouvellement de session ; null si jamais connecté. */
  last_activity_at: string | null;
};

const activityFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/** Ligne affichée sous le statut d'un compte : « Dernière activité le 18 déc. 2026 à 14:32 ». */
export function lastActivityLabel(lastActivityAt: string | null): string {
  if (!lastActivityAt) return "Jamais connecté";
  return `Dernière activité le ${activityFormat.format(new Date(lastActivityAt))}`;
}

export type AdminUserDetail = AdminUser & {
  platform_roles: string[];
  organizations: {
    organization_id: string;
    legal_name: string;
    type: string;
    status: string;
    role: string;
    member_since: string;
  }[];
  sessions: {
    id: string;
    device_name: string | null;
    device_type: string;
    user_agent: string | null;
    started_at: string;
    last_used_at: string;
    expires_at: string;
  }[];
};

export type PlatformRole = { id: string; code: string; scope: string; permissions: string[]; all_permissions: boolean };

export type AdminOrganization = {
  id: string;
  type: string;
  legal_name: string;
  trade_name: string | null;
  siret: string | null;
  legal_form: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string | null;
  city: string | null;
  country_code: string;
  status: string;
  technician_structure: string | null;
  created_at: string;
  suspended_at: string | null;
  suspension_reason: string | null;
  archived_at: string | null;
};

export type AdminOrganizationDetail = AdminOrganization & {
  members: { user_id: string; email: string; first_name: string; last_name: string; role_id: string; role: string; member_since: string }[];
  members_total: number;
  establishments: { id: string; name: string; postal_code: string; city: string; archived_at: string | null }[];
  establishments_total: number;
};

/** Motif exigé par l'API pour suspendre ou réactiver (3 à 1000 caractères). */
export const REASON_MIN = 3;
export const REASON_MAX = 1000;

/** Nom des rôles plateforme ; le code brut pour un rôle sans nom validé (glossaire). */
const PLATFORM_ROLE_LABEL: Record<string, string> = { SUPER_ADMIN: "Super-administrateur" };
export const platformRoleLabel = (code: string) => PLATFORM_ROLE_LABEL[code] ?? code;

export const ROLE_SCOPES = ["PLATFORM", "CUSTOMER", "TECHNICIAN"] as const;
export const ROLE_SCOPE_LABEL: Record<string, string> = {
  PLATFORM: "Équipe Kitchn",
  CUSTOMER: "Restaurateurs",
  TECHNICIAN: "Techniciens",
};
