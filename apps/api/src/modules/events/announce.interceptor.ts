import {
  type CallHandler,
  type ExecutionContext,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { mergeMap, type Observable } from 'rxjs';
import {
  type OrganizationPermissionRequirement,
  REQUIRED_ORGANIZATION_PERMISSION_KEY,
} from '../../core/auth/permissions.decorator.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  ANNOUNCES_KEY,
  type Announcement,
} from '../../core/events/announces.decorator.js';
import { ChangePublisher } from '../../core/events/change-publisher.js';
import { EventBus } from '../../core/events/event-bus.js';

/**
 * Après chaque écriture réussie sur une demande, une affectation, une proposition ou un devis, annonce le changement
 * aux écrans ouverts (ADR 0027). Placé ici et non dans chaque service : une nouvelle route ne peut pas l'oublier. Les
 * traitements périodiques du worker, sans route, appellent ChangePublisher eux-mêmes.
 */
@Injectable()
export class AnnounceInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
    private readonly bus: EventBus,
    private readonly changes: ChangePublisher,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (!this.bus.enabled) return next.handle();
    const request = context.switchToHttp().getRequest<Request>();
    const targets = [context.getHandler(), context.getClass()];
    const scope = this.reflector.getAllAndOverride<
      OrganizationPermissionRequirement | undefined
    >(REQUIRED_ORGANIZATION_PERMISSION_KEY, targets);
    const what = this.reflector.getAllAndOverride<Announcement | undefined>(
      ANNOUNCES_KEY,
      targets,
    );
    if (request.method === 'GET' || !scope || what === 'nothing')
      return next.handle();
    const id = request.params[scope.param];
    if (typeof id !== 'string') return next.handle();
    return next.handle().pipe(
      mergeMap(async (result: unknown) => {
        const requestId = await this.requestOf(scope.source, id);
        if (requestId)
          await (what === 'conversation'
            ? this.changes.conversationChanged(requestId)
            : this.changes.requestChanged(requestId));
        return result;
      }),
    );
  }

  /** Demande concernée, lue avec les droits de l'appelant ; `null` pour une autre ressource. */
  private async requestOf(source: string, id: string): Promise<string | null> {
    const select = { where: { id }, select: { serviceRequestId: true } };
    try {
      if (source === 'service_request') return id;
      const row =
        source === 'assignment'
          ? await this.prisma.client.assignment.findUnique(select)
          : source === 'technician_offer'
            ? await this.prisma.client.technicianOffer.findUnique(select)
            : source === 'quote'
              ? await this.prisma.client.quote.findUnique(select)
              : null;
      return row?.serviceRequestId ?? null;
    } catch {
      return null; // l'écriture est faite : ne jamais la faire échouer pour une annonce
    }
  }
}
