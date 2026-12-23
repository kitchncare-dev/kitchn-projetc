import {
  applyDecorators,
  CanActivate,
  createParamDecorator,
  ExecutionContext,
  HttpStatus,
  Injectable,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';
import type { Request } from 'express';
import { Public } from '../../../core/auth/public.decorator.js';
import { PrismaService } from '../../../core/database/prisma.service.js';
import { requestContext } from '../../../core/database/request-context.js';
import { ApiException } from '../../../core/errors/api-exceptions.js';
import {
  OrganizationAccessService,
  SPARE_PART_MANAGE,
  type OrganizationAccess,
} from '../../organizations/organization-access.service.js';
import { hashSyncToken, SYNC_TOKEN_PREFIX } from './sync-token.js';

/** Appelant authentifié par un jeton de synchronisation : l'organisation du jeton et le compte qui l'a créé. */
export interface SyncCaller {
  access: OrganizationAccess;
  userId: string;
}

type SyncRequest = Request & { syncCaller?: SyncCaller };

const INVALID = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    'Jeton de synchronisation invalide ou révoqué',
    'invalid_sync_token',
  );

function bearer(request: Request): string | null {
  const [scheme, token] = (request.headers.authorization ?? '').split(' ');
  return scheme === 'Bearer' && token ? token : null;
}

/**
 * Jeton de synchronisation des pièces (F31, R28) : retrouvé par son empreinte, il vaut le compte qui l'a créé, dont
 * les droits sont revérifiés à chaque appel (membre actif, permission spare_part.manage, organisation non suspendue).
 * L'organisation vient toujours du jeton, jamais du corps de la requête. Ce jeton n'ouvre aucune autre route.
 */
@Injectable()
export class SparePartSyncTokenGuard implements CanActivate {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<SyncRequest>();
    const token = bearer(request);
    if (!token?.startsWith(SYNC_TOKEN_PREFIX)) throw INVALID();
    const [found] = await this.prisma.client.$queryRaw<
      { organization_id: string; user_id: string }[]
    >`SELECT organization_id, user_id FROM app.spare_part_integration_by_token(${hashSyncToken(token)})`;
    if (!found) throw INVALID();
    // Utilisateur de la requête pour la base de données (Row-Level Security, ADR 0007)
    const store = requestContext.getStore();
    if (store) store.userId = found.user_id;
    let access: OrganizationAccess;
    try {
      access = await this.organizations.require(
        found.user_id,
        found.organization_id,
        SPARE_PART_MANAGE,
      );
    } catch (error) {
      const code =
        error instanceof ApiException
          ? (error.getResponse() as { code?: string }).code
          : undefined;
      if (code === 'organization_suspended') throw error;
      throw INVALID();
    }
    request.syncCaller = { access, userId: found.user_id };
    return true;
  }
}

/** Limite par jeton (empreinte), pas par adresse : les appels peuvent tous venir du même relais. */
@Injectable()
export class SparePartSyncThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(
    request: Record<string, unknown>,
  ): Promise<string> {
    const token = bearer(request as unknown as Request);
    return Promise.resolve(
      token ? `sync:${hashSyncToken(token)}` : 'sync:anonyme',
    );
  }
}

/** Route ouverte au seul jeton de synchronisation (pas à la session d'un utilisateur). */
export function SparePartSyncTokenAuth(): MethodDecorator & ClassDecorator {
  return applyDecorators(
    Public(),
    Throttle({ default: { limit: 30, ttl: 60_000 } }),
    UseGuards(SparePartSyncThrottlerGuard, SparePartSyncTokenGuard),
    ApiBearerAuth('sync-token'),
    ApiUnauthorizedResponse({ description: 'invalid_sync_token' }),
  );
}

export const CurrentSyncCaller = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): SyncCaller => {
    const caller = ctx.switchToHttp().getRequest<SyncRequest>().syncCaller;
    if (!caller) throw INVALID();
    return caller;
  },
);
