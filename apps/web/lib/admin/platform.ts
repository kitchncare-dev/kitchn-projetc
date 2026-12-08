// Accès plateforme (docs/web/pages-admin.md, docs/web/espaces.md). Partagé par proxy.ts, les layouts et les pages.

export const SUPER_ADMIN = "SUPER_ADMIN";

export type PlatformAccess = { roles: string[]; permissions: string[] };

export const NO_PLATFORM: PlatformAccess = { roles: [], permissions: [] };

export type MfaStatus = { enabled: boolean; pending: boolean; session_verified: boolean; required: boolean };

/** L'espace d'administration s'ouvre avec au moins un rôle plateforme. */
export const isPlatformUser = (access: PlatformAccess | null | undefined) => (access?.roles.length ?? 0) > 0;

/** Même règle que l'API : `SUPER_ADMIN` a toutes les permissions plateforme. Sert à l'affichage seulement. */
export const can = (access: PlatformAccess, permission: string) =>
  access.roles.includes(SUPER_ADMIN) || access.permissions.includes(permission);

export const ADMIN_HOME = "/admin";
export const ADMIN_SECURITY = "/admin/securite";
export const ADMIN_VERIFICATION = "/admin/verification";
