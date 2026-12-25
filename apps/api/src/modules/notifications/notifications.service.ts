import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ChangePublisher } from '../../core/events/change-publisher.js';
import { requestContext } from '../../core/database/request-context.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page } from '../../core/pagination/pagination.js';
import type { Notification, Prisma } from '../../generated/prisma/client.js';
import { MailQueue } from '../mail/mail-queue.js';
import { notificationEmail } from '../mail/mail-templates.js';
import { MailSettings } from '../mail/mail.module.js';
import type {
  NotificationDto,
  PaginatedNotificationsDto,
} from './dto/notification.dto.js';

export interface NotificationRecipient {
  id: string;
  email: string;
  firstName: string;
}

export interface NotificationInput {
  /** « ressource.evenement » */
  type: string;
  title: string;
  body: string;
  /** Chemin du front (commence par « / ») */
  link?: string | null;
  data?: Record<string, string | number | boolean | null>;
  /** Une notification de même clé n'est créée (et envoyée) qu'une fois par destinataire */
  dedupeKey?: string | null;
  /** Envoyer aussi un e-mail */
  email?: boolean;
}

export function toNotificationDto(notification: Notification): NotificationDto {
  return {
    id: notification.id,
    type: notification.type,
    title: notification.title,
    body: notification.body,
    link: notification.link,
    data: (notification.data as Record<string, unknown> | null) ?? null,
    read_at: notification.readAt?.toISOString() ?? null,
    created_at: notification.createdAt.toISOString(),
  };
}

/**
 * Centre de notifications (F12) : seul module qui écrit dans notifications. Une notification est visible de son
 * seul destinataire (RLS) ; elle peut être doublée d'un e-mail, déposé dans la file (MailQueue).
 */
@Injectable()
export class NotificationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mailQueue: MailQueue,
    private readonly mailSettings: MailSettings,
    private readonly changes: ChangePublisher,
  ) {}

  /**
   * Crée une notification pour un utilisateur, dans son contexte (RLS : seul le destinataire écrit et lit ses
   * notifications), puis dépose l'e-mail éventuel. Hors transaction : à appeler après l'opération qui la motive.
   * Renvoie false si une notification de même dedupeKey existait déjà (rien n'est envoyé).
   */
  async notify(
    recipient: NotificationRecipient,
    input: NotificationInput,
  ): Promise<boolean> {
    const parent = requestContext.getStore() ?? {};
    const { count } = await requestContext.run(
      { ...parent, userId: recipient.id },
      // Attendue dans le contexte : une requête Prisma ne part qu'au premier await (connexion réservée ici)
      async () =>
        await this.prisma.client.notification.createMany({
          data: [
            {
              userId: recipient.id,
              type: input.type,
              title: input.title,
              body: input.body,
              link: input.link ?? null,
              data: (input.data ?? undefined) as
                Prisma.InputJsonValue | undefined,
              dedupeKey: input.dedupeKey ?? null,
            },
          ],
          skipDuplicates: true,
        }),
    );
    if (count === 0) return false;
    await this.changes.notificationsChanged(recipient.id);
    if (input.email) {
      await this.mailQueue.enqueue(
        notificationEmail({
          to: recipient.email,
          firstName: recipient.firstName,
          type: input.type,
          title: input.title,
          body: input.body,
          url: input.link ? this.mailSettings.link(input.link) : null,
        }),
      );
    }
    return true;
  }

  /**
   * Retire les notifications non lues de messages retirés (F22) : leur texte en donnait un extrait. La clé de
   * dédoublonnage est libérée, pour que le message suivant prévienne à nouveau.
   */
  async withdrawMessages(
    recipientId: string,
    messageIds: string[],
  ): Promise<void> {
    if (!messageIds.length) return;
    const parent = requestContext.getStore() ?? {};
    const { count } = await requestContext.run(
      { ...parent, userId: recipientId },
      async () =>
        await this.prisma.client.notification.updateMany({
          where: {
            userId: recipientId,
            type: 'message.created',
            readAt: null,
            deletedAt: null,
            OR: messageIds.map((id) => ({
              data: { path: ['message_id'], equals: id },
            })),
          },
          data: { deletedAt: new Date(), dedupeKey: null },
        }),
    );
    if (count) await this.changes.notificationsChanged(recipientId);
  }

  async list(
    userId: string,
    unreadOnly: boolean,
    page: Page,
  ): Promise<PaginatedNotificationsDto> {
    const where: Prisma.NotificationWhereInput = {
      userId,
      deletedAt: null,
      ...(unreadOnly ? { readAt: null } : {}),
    };
    const [items, total, unread] = await Promise.all([
      this.prisma.client.notification.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.notification.count({ where }),
      this.unreadCount(userId),
    ]);
    return { items: items.map(toNotificationDto), total, unread_count: unread };
  }

  unreadCount(userId: string): Promise<number> {
    return this.prisma.client.notification.count({
      where: { userId, readAt: null, deletedAt: null },
    });
  }

  async markRead(userId: string, id: string): Promise<NotificationDto> {
    await this.prisma.client.notification.updateMany({
      where: { id, userId, readAt: null, deletedAt: null },
      data: { readAt: new Date() },
    });
    const notification = await this.prisma.client.notification.findFirst({
      where: { id, userId, deletedAt: null },
    });
    if (!notification)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Notification introuvable',
        'notification_not_found',
      );
    return toNotificationDto(notification);
  }

  async markAllRead(userId: string): Promise<number> {
    const { count } = await this.prisma.client.notification.updateMany({
      where: { userId, readAt: null, deletedAt: null },
      data: { readAt: new Date() },
    });
    return count;
  }

  /**
   * Supprime une notification : masquée aussitôt, effacée de la base 2 jours après (purge quotidienne). 404 si
   * elle n'existe pas ou est déjà supprimée.
   */
  async remove(userId: string, id: string): Promise<void> {
    const { count } = await this.prisma.client.notification.updateMany({
      where: { id, userId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    if (!count)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Notification introuvable',
        'notification_not_found',
      );
  }

  /** Supprime toutes ses notifications (ou seulement les lues) ; renvoie le nombre supprimé. */
  async removeAll(userId: string, readOnly: boolean): Promise<number> {
    const { count } = await this.prisma.client.notification.updateMany({
      where: {
        userId,
        deletedAt: null,
        ...(readOnly ? { readAt: { not: null } } : {}),
      },
      data: { deletedAt: new Date() },
    });
    return count;
  }

  /**
   * Efface de la base les notifications supprimées depuis plus de 2 jours (tâche quotidienne, toutes personnes
   * confondues) : fonction de la base, app_runtime n'a pas le droit DELETE.
   */
  async purgeDeleted(): Promise<number> {
    const [row] = await this.prisma.client.$queryRaw<{ purged: number }[]>`
      SELECT app.purge_deleted_notifications() AS purged`;
    return row?.purged ?? 0;
  }
}
