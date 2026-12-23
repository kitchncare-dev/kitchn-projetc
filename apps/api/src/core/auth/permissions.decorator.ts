import { SetMetadata } from '@nestjs/common';

export const REQUIRED_PERMISSION_KEY = 'requiredPermission';
export const AUTHENTICATED_ONLY_KEY = 'authenticatedOnly';
export const ALLOWED_WITH_TEMPORARY_PASSWORD_KEY =
  'allowedWithTemporaryPassword';

/**
 * Route permise à un compte dont le mot de passe est provisoire (créé par une société, R14) : le compte ne fait
 * rien d'autre que changer son mot de passe, lire son profil, accepter les documents légaux et se déconnecter.
 */
export const AllowedWithTemporaryPassword = (): MethodDecorator &
  ClassDecorator => SetMetadata(ALLOWED_WITH_TEMPORARY_PASSWORD_KEY, true);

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

/** Ressources qu'une route d'organisation peut désigner par son paramètre. */
export type ScopeSource =
  | 'organization'
  | 'establishment'
  | 'library'
  | 'equipment'
  | 'equipment_document'
  | 'service_request'
  | 'technician_offer'
  | 'assignment'
  | 'quote';

export const REQUIRED_ORGANIZATION_PERMISSION_KEY =
  'requiredOrganizationPermission';

/** Où trouver l'organisation d'une route : paramètre d'organisation ou d'établissement. */
export interface OrganizationPermissionRequirement {
  permission: string;
  /**
   * Ce que désigne le paramètre de route : l'organisation elle-même, ou une ressource qui y est rattachée
   * (établissement, bibliothèque, équipement, document d'équipement), dont l'établissement est alors vérifié.
   */
  source: ScopeSource;
  /** Nom du paramètre de route (défaut : « id »). */
  param: string;
}
