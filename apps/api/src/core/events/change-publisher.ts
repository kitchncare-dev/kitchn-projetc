import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service.js';
import { asDispatchSystem } from '../database/request-context.js';
import { audience } from './audience.js';
import { EventBus, type Delivery } from './event-bus.js';

/** Affectation ou proposition modifiée depuis peu : prévenue même si elle vient de se terminer. */
const RECENT_MS = 120_000;

/**
 * Annonce des changements aux écrans ouverts (ADR 0027), à appeler après la transaction. Ne lève jamais d'erreur :
 * l'opération est déjà faite, et les écrans ont leurs relevés en secours.
 */
@Injectable()
export class ChangePublisher {
  private readonly logger = new Logger(ChangePublisher.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bus: EventBus,
  ) {}

  /** La demande a changé : le restaurateur, le technicien affecté, et ceux dont la proposition vient de changer. */
  requestChanged(serviceRequestId: string): Promise<void> {
    return this.emit(async () => {
      const row = await this.involved(serviceRequestId);
      if (!row) return [];
      return [
        {
          to: this.customers(row),
          event: { type: 'request.changed', id: serviceRequestId },
        },
        ...row.assignments.map((assignment): Delivery => ({
          to: this.technicians(assignment),
          event: { type: 'assignment.changed', id: assignment.id },
        })),
        ...(row.offers.length
          ? [
              {
                to: [
                  ...new Set(
                    row.offers.flatMap((offer) =>
                      this.technicians({
                        technicianOrganizationId:
                          offer.technicianOrganizationId,
                        technicianUserId: offer.technicianProfile.userId,
                      }),
                    ),
                  ),
                ],
                event: { type: 'offers.changed' as const },
              },
            ]
          : []),
      ];
    });
  }

  /** Nouveau message : les deux côtés, chacun avec l'identifiant qu'il connaît (demande ou affectation). */
  conversationChanged(serviceRequestId: string): Promise<void> {
    return this.emit(async () => {
      const row = await this.involved(serviceRequestId);
      if (!row) return [];
      return [
        {
          to: this.customers(row),
          event: { type: 'conversation.changed', id: serviceRequestId },
        },
        ...row.assignments.map((assignment): Delivery => ({
          to: this.technicians(assignment),
          event: { type: 'conversation.changed', id: assignment.id },
        })),
      ];
    });
  }

  notificationsChanged(userId: string): Promise<void> {
    return this.emit(() =>
      Promise.resolve([
        {
          to: [audience.user(userId)],
          event: { type: 'notifications.changed' },
        },
      ]),
    );
  }

  private customers(row: {
    organizationId: string;
    establishmentId: string;
  }): string[] {
    return [
      audience.customer(row.organizationId),
      audience.establishment(row.establishmentId),
    ];
  }

  private technicians(row: {
    technicianOrganizationId: string;
    technicianUserId: string;
  }): string[] {
    return [
      audience.user(row.technicianUserId),
      audience.team(row.technicianOrganizationId),
    ];
  }

  /**
   * Les deux côtés d'une demande. Contexte « dispatch » : le seul qui les voit ensemble (RLS). Rien de ce qui est lu
   * ici n'est renvoyé, sauf l'identifiant que chaque destinataire connaît déjà.
   */
  private involved(id: string) {
    const recent = new Date(Date.now() - RECENT_MS);
    return asDispatchSystem(
      async () =>
        await this.prisma.client.serviceRequest.findUnique({
          where: { id },
          select: {
            organizationId: true,
            establishmentId: true,
            assignments: {
              where: {
                OR: [
                  { status: { in: ['ACTIVE', 'COMPLETED'] } },
                  { updatedAt: { gte: recent } },
                ],
              },
              select: {
                id: true,
                technicianOrganizationId: true,
                technicianUserId: true,
              },
            },
            offers: {
              where: { updatedAt: { gte: recent } },
              select: {
                technicianOrganizationId: true,
                technicianProfile: { select: { userId: true } },
              },
            },
          },
        }),
    );
  }

  private async emit(deliveries: () => Promise<Delivery[]>): Promise<void> {
    if (!this.bus.enabled) return;
    try {
      const list = await deliveries();
      if (list.length) await this.bus.publish(list);
    } catch (error) {
      this.logger.warn(
        `Changement non annoncé : ${error instanceof Error ? error.message : 'erreur'}`,
      );
    }
  }
}
