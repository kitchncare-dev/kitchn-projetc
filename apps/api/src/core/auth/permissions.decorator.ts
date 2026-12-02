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
