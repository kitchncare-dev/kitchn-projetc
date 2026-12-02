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
  UUID_PATTERN,
  type OrganizationAccess,
} from './organization-access.service.js';

export type OrganizationRequest = AuthenticatedRequest & {
  organizationAccess?: OrganizationAccess;
};

/**
 * Vérifie la permission d'organisation déclarée par @RequireOrganizationPermission, après la garde globale
 * (qui a déjà authentifié l'utilisateur). Pour une route d'établissement, vérifie aussi l'accès à cet établissement.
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
    const organizationId =
      requirement.source === 'organization'
        ? id
        : await this.access.organizationOfEstablishment(id);
    if (!organizationId) throw OUT_OF_SCOPE('establishment');

    const access = await this.access.require(
      request.auth.userId,
      organizationId,
      requirement.permission,
      requirement.source,
    );
    if (
      requirement.source === 'establishment' &&
      !(await this.access.canAccessEstablishment(
        access,
        request.auth.userId,
        id,
      ))
    ) {
      throw OUT_OF_SCOPE('establishment');
    }
    request.organizationAccess = access;
    return true;
  }
}
