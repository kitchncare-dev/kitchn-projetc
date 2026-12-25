import { Injectable, Logger } from '@nestjs/common';
import {
  asMessagesSystem,
  requestContext,
} from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { ChangePublisher } from '../../core/events/change-publisher.js';
import type { MessageHold } from '../../generated/prisma/client.js';
import { MessagesService } from './messages.service.js';

/** Messages traités au plus par passage. */
const SWEEP_LIMIT = 200;

/**
 * Messages retenus (F22) : à l'échéance, si aucun message suivant n'a complété un numéro de téléphone, ils partent
 * comme un envoi ordinaire, au nom et avec les droits de leur auteur. Appelé par le worker.
 */
@Injectable()
export class MessageHoldsService {
  private readonly logger = new Logger(MessageHoldsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly messages: MessagesService,
    private readonly changes: ChangePublisher,
  ) {}

  async sweep(now = new Date()): Promise<{ released: number }> {
    const due = await asMessagesSystem(
      async () =>
        await this.prisma.client.messageHold.findMany({
          where: { status: 'PENDING', heldUntil: { lte: now } },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
          take: SWEEP_LIMIT,
        }),
    );
    let released = 0;
    for (const hold of due) if (await this.release(hold)) released += 1;
    return { released };
  }

  private async release(hold: MessageHold): Promise<boolean> {
    try {
      const sent = await requestContext.run(
        { userId: hold.authorUserId },
        async () => await this.messages.releaseHold(hold),
      );
      if (sent) await this.changes.conversationChanged(hold.serviceRequestId);
      return sent;
    } catch (error) {
      if (error instanceof ApiException) {
        // Désistement ou auteur parti de l'organisation : il n'aurait plus le droit d'écrire
        await asMessagesSystem(
          async () =>
            await this.prisma.client.messageHold.updateMany({
              where: { id: hold.id, status: 'PENDING' },
              data: { status: 'BLOCKED', body: null },
            }),
        );
        return false;
      }
      // Panne passagère : toujours en attente, repris au passage suivant
      this.logger.error(
        `Message en attente non envoyé : ${(error as Error).message}`,
      );
      return false;
    }
  }
}
