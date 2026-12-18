import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page } from '../../core/pagination/pagination.js';
import type { ContactMessage } from '../../generated/prisma/client.js';
import type {
  ContactMessageStatus,
  CreateContactMessageDto,
} from './dto/contact-message.dto.js';

/** Messages de la page publique « Nous contacter » : dépôt sans compte, lecture et suivi par l'administration. */
@Injectable()
export class ContactService {
  constructor(private readonly prisma: PrismaService) {}

  /** Dépôt d'un message ; sans RETURNING : l'expéditeur n'a pas le droit de relire la table (RLS). */
  async create(input: CreateContactMessageDto): Promise<void> {
    await this.prisma.client.contactMessage.createMany({
      data: [
        {
          name: input.name,
          email: input.email,
          subject: input.subject,
          message: input.message,
        },
      ],
    });
  }

  /** Messages du plus récent au plus ancien, avec le nombre de messages à traiter. */
  async list(
    status: ContactMessageStatus | undefined,
    page: Page,
  ): Promise<{ items: ContactMessage[]; total: number; openCount: number }> {
    const where =
      status === 'OPEN'
        ? { handledAt: null }
        : status === 'HANDLED'
          ? { handledAt: { not: null } }
          : {};
    const [items, total, openCount] = await Promise.all([
      this.prisma.client.contactMessage.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        take: page.take,
        skip: page.skip,
      }),
      this.prisma.client.contactMessage.count({ where }),
      this.prisma.client.contactMessage.count({ where: { handledAt: null } }),
    ]);
    return { items, total, openCount };
  }

  /** Marque un message traité (idempotent : la première date est conservée). */
  async markHandled(id: string, userId: string): Promise<ContactMessage> {
    const message = await this.get(id);
    if (message.handledAt) return message;
    return this.prisma.client.contactMessage.update({
      where: { id },
      data: { handledAt: new Date(), handledById: userId },
    });
  }

  /** Remet un message dans les messages à traiter. */
  async reopen(id: string): Promise<ContactMessage> {
    const message = await this.get(id);
    if (!message.handledAt) return message;
    return this.prisma.client.contactMessage.update({
      where: { id },
      data: { handledAt: null, handledById: null },
    });
  }

  private async get(id: string): Promise<ContactMessage> {
    const message = await this.prisma.client.contactMessage.findUnique({
      where: { id },
    });
    if (!message) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Message introuvable',
        'contact_message_not_found',
      );
    }
    return message;
  }
}
