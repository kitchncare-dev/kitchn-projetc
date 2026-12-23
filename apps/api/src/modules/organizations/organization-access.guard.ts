import { CanActivate, ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../../core/auth/auth-context.js';
import {
  REQUIRED_ORGANIZATION_PERMISSION_KEY,
  type OrganizationPermissionRequirement,
} from '../../core/auth/permissions.decorator.js';
import {
  OrganizationAccessService,
  OUT_OF_SCOPE,
  TEAM_MANAGE,
  UUID_PATTERN,
  type OrganizationAccess,
} from './organization-access.service.js';

export type OrganizationRequest = AuthenticatedRequest & {
  organizationAccess?: OrganizationAccess;
};

/**
 * Vérifie la permission d'organisation déclarée par @RequireOrganizationPermission, après la garde globale
 * (qui a déjà authentifié l'utilisateur). Pour une ressource rattachée à un établissement (établissement, bibliothèque,
 * équipement, document), vérifie aussi l'accès à cet établissement.
 * Pose le résultat sur la requête (request.organizationAccess) pour les contrôleurs.
 */
@Injectable()
export class OrganizationAccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: OrganizationAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requirement = this.reflector.getAllAndOverride<
      OrganizationPermissionRequirement | undefined
    >(REQUIRED_ORGANIZATION_PERMISSION_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    const request = context.switchToHttp().getRequest<OrganizationRequest>();
    if (!requirement || !request.auth) throw OUT_OF_SCOPE();

    const id = String(request.params[requirement.param] ?? '');
    if (!UUID_PATTERN.test(id)) throw OUT_OF_SCOPE(requirement.source);
    const scope = await this.access.resolveScope(requirement.source, id);
    if (!scope) throw OUT_OF_SCOPE(requirement.source);

    const access = await this.access.require(
      request.auth.userId,
      scope.organizationId,
      requirement.permission,
      requirement.source,
    );
    if (
      scope.establishmentId &&
      !(await this.access.canAccessEstablishment(
        access,
        request.auth.userId,
        scope.establishmentId,
      ))
    ) {
      throw OUT_OF_SCOPE(requirement.source);
    }
    // Équipe technicienne : la proposition ou la mission d'un collègue reste invisible (sauf gestion de l'équipe)
    if (
      scope.technicianUserId &&
      scope.technicianUserId !== request.auth.userId &&
      !access.permissions.has(TEAM_MANAGE)
    ) {
      throw OUT_OF_SCOPE(requirement.source);
    }
    request.organizationAccess = access;
    return true;
  }
}
