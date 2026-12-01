import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'isPublic';

/**
 * Route accessible sans authentification. Toute autre route exige un access token valide
 * (garde globale du module auth). À réserver aux routes listées « public » dans docs/architecture/routes.md.
 */
export const Public = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_KEY, true);
