import {
  applyDecorators,
  createParamDecorator,
  ExecutionContext,
  ParseUUIDPipe,
  SetMetadata,
  UseGuards,
} from '@nestjs/common';
import {
  REQUIRED_ORGANIZATION_PERMISSION_KEY,
  type ScopeSource,
} from '../../core/auth/permissions.decorator.js';
import {
  OrganizationAccessGuard,
  type OrganizationRequest,
} from './organization-access.guard.js';
import type { OrganizationAccess } from './organization-access.service.js';

/**
 * Route réservée aux membres d'une organisation ayant la permission donnée.
 * - source « organization » : le paramètre de route (défaut « id ») est l'organisation ;
 * - source « establishment », « library », « equipment », « equipment_document » : une ressource rattachée,
 *   dont l'organisation est retrouvée et l'établissement vérifié (résolveurs enregistrés par les modules).
 * Pose la métadonnée (lue par la garde globale) ET la garde qui fait la vérification : impossible d'oublier l'une.
 */
export const RequireOrganizationPermission = (
  permission: string,
  source: ScopeSource = 'organization',
  param = 'id',
): MethodDecorator & ClassDecorator =>
  applyDecorators(
    SetMetadata(REQUIRED_ORGANIZATION_PERMISSION_KEY, {
      permission,
      source,
      param,
    }),
    UseGuards(OrganizationAccessGuard),
  );

/** Injecte les droits résolus par la garde : `@CurrentOrganizationAccess() access: OrganizationAccess`. */
export const CurrentOrganizationAccess = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): OrganizationAccess => {
    const request = ctx.switchToHttp().getRequest<OrganizationRequest>();
    if (!request.organizationAccess)
      throw new Error(
        'CurrentOrganizationAccess sans @RequireOrganizationPermission.',
      );
    return request.organizationAccess;
  },
);

/** Identifiant UUID dans l'URL : format invalide = 404 (comme une ressource hors périmètre). */
export const UUID_PARAM = new ParseUUIDPipe({ errorHttpStatusCode: 404 });
