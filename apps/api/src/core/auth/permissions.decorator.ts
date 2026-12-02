import { SetMetadata } from '@nestjs/common';

export const REQUIRED_PERMISSION_KEY = 'requiredPermission';
export const AUTHENTICATED_ONLY_KEY = 'authenticatedOnly';

/**
 * Route réservée aux utilisateurs ayant la permission donnée (docs/architecture/securite.md).
 * Le contrôle de périmètre (organisation, établissement…) reste à faire dans le service.
 */
export const RequirePermission = (
  permission: string,
): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRED_PERMISSION_KEY, permission);

/**
 * Route accessible à tout utilisateur connecté, sur ses propres données (« connecté » dans routes.md).
 * Toute route doit porter @Public(), @AuthenticatedOnly() ou @RequirePermission(...) : sinon elle est refusée.
 */
export const AuthenticatedOnly = (): MethodDecorator & ClassDecorator =>
  SetMetadata(AUTHENTICATED_ONLY_KEY, true);

export const REQUIRED_ORGANIZATION_PERMISSION_KEY =
  'requiredOrganizationPermission';

/** Où trouver l'organisation d'une route : paramètre d'organisation ou d'établissement. */
export interface OrganizationPermissionRequirement {
  permission: string;
  /** « organization » : le paramètre est l'identifiant de l'organisation ; « establishment » : celui d'un établissement. */
  source: 'organization' | 'establishment';
  /** Nom du paramètre de route (défaut : « id »). */
  param: string;
}
