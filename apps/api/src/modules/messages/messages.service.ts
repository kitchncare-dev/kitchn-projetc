import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Assignment, Prisma } from '../../generated/prisma/client.js';
import { AssignmentsService } from '../dispatch/assignments.service.js';
import { detectFileType } from '../files/file-type.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import { OUT_OF_SCOPE } from '../organizations/organization-access.service.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import type { ConversationDto, MessageDto } from './dto/message.dto.js';
import {
  CONTACT_REFUSAL,
  contactDetailsIn,
  conversationActions,
  MAX_LISTED_MESSAGES,
  MAX_MESSAGE_PHOTOS,
  messageNotificationKey,
  notificationBody,
  type MessageSide,
} from './message-rules.js';

export const MESSAGE_SEND = 'message.send';

const MESSAGE_INCLUDE = {
  file: {
    select: {
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      purgedAt: true,
    },
  },
} satisfies Prisma.ServiceRequestMessageInclude;
type MessageRow = Prisma.ServiceRequestMessageGetPayload<{
  include: typeof MESSAGE_INCLUDE;
}>;

const CONVERSATION_CLOSED = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'La conversation n’est pas ouverte : elle commence quand un technicien accepte la demande et passe en lecture seule après un désistement',
    'conversation_closed',
  );
const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);
const PHOTO_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Photo introuvable',
    'photo_not_found',
  );

type Where = { serviceRequestId: string } | { assignmentId: string };

/** Conversation ouverte : affectation active ou clôturée (pas après un désistement). */
const isOpen = (assignment: Assignment) =>
  assignment.status === 'ACTIVE' || assignment.status === 'COMPLETED';

/**
 * Messagerie liée à une demande (F22) : conversation entre l'organisation cliente (membres qui voient la demande)
 * et l'organisation du technicien affecté. Ouverte dès l'acceptation et toujours ouverte après la clôture (questions du
 * client) ; en lecture seule après un désistement. Les coordonnées (liens, e-mails, téléphones) sont refusées
 * (modération automatique). Un message (texte, photo ou les deux) n'est jamais modifié ni supprimé.
 * Chaque message prévient l'autre côté dans le centre de notifications (une notification par fenêtre de 10 min).
 * Seul module qui écrit dans service_request_messages.
 */
@Injectable()
export class MessagesService {
  private readonly logger = new Logger(MessagesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly requests: ServiceRequestsService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
  ) {}

  // ------------------------------------------------------------------ restaurateur

  /** Conversation d'une demande : tous ses messages (affectations successives comprises). */
  async forRequest(
    access: OrganizationAccess,
    serviceRequestId: string,
    userId: string,
  ): Promise<ConversationDto> {
    const open =
      await this.assignments.openConversationForRequest(serviceRequestId);
    return this.conversation(
      { serviceRequestId },
      Boolean(open),
      access,
      userId,
      { serviceRequestId, side: 'CUSTOMER' },
    );
  }

  /** Message d'un membre de l'organisation cliente, technicien affecté ou intervention clôturée. */
  async sendAsCustomer(
    serviceRequestId: string,
    userId: string,
    body: string | null | undefined,
    upload: UploadedFileData | undefined,
  ): Promise<MessageDto> {
    const assignment =
      await this.assignments.openConversationForRequest(serviceRequestId);
    if (!assignment) throw CONVERSATION_CLOSED();
    const row = await this.create(assignment, 'CUSTOMER', userId, body, upload);
    await this.notify(assignment.technicianUserId, userId, row, {
      link: `/technicien/affectations/${assignment.id}#conversation`,
    });
    return toDto(row, userId);
  }

  // ------------------------------------------------------------------ technicien

  /** Conversation d'une affectation (organisation du technicien), lisible après la clôture. */
  async forAssignment(
    access: OrganizationAccess,
    assignmentId: string,
    userId: string,
  ): Promise<ConversationDto> {
    const assignment = await this.assignments.find(assignmentId);
    return this.conversation(
      { assignmentId },
      isOpen(assignment),
      access,
      userId,
      { serviceRequestId: assignment.serviceRequestId, side: 'TECHNICIAN' },
    );
  }

  /** Message d'un membre de l'organisation du technicien : affectation active ou clôturée. */
  async sendAsTechnician(
    assignmentId: string,
    userId: string,
    body: string | null | undefined,
    upload: UploadedFileData | undefined,
  ): Promise<MessageDto> {
    const assignment = await this.assignments.find(assignmentId);
    if (!isOpen(assignment)) throw CONVERSATION_CLOSED();
    // Après la clôture, la demande n'est plus lisible par le technicien : seul son créateur l'est
    const recipientId =
      assignment.status === 'ACTIVE'
        ? (await this.requests.findAssigned([assignment.serviceRequestId]))[0]
            ?.createdById
        : await this.assignments.completedRequestCreator(assignment.id);
    if (!recipientId) throw OUT_OF_SCOPE('assignment');
    const row = await this.create(
      assignment,
      'TECHNICIAN',
      userId,
      body,
      upload,
    );
    await this.notify(recipientId, userId, row, {
      link: `/demandes/${assignment.serviceRequestId}#conversation`,
    });
    return toDto(row, userId);
  }

  // ------------------------------------------------------------------ commun

  /** Conversation lue par le restaurateur (messagerie ouverte à l'écran) : les messages reçus jusqu'ici sont lus. */
  async markReadForRequest(
    access: OrganizationAccess,
    serviceRequestId: string,
    userId: string,
  ): Promise<void> {
    await this.markRead(serviceRequestId, userId, access.organization.id);
  }

  /** Conversation lue par le technicien (messagerie ouverte à l'écran). */
  async markReadForAssignment(
    access: OrganizationAccess,
    assignmentId: string,
    userId: string,
  ): Promise<void> {
    const assignment = await this.assignments.find(assignmentId);
    await this.markRead(
      assignment.serviceRequestId,
      userId,
      access.organization.id,
    );
  }

  private async markRead(
    serviceRequestId: string,
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.client.messageRead.upsert({
      where: { serviceRequestId_userId: { serviceRequestId, userId } },
      create: { serviceRequestId, userId, organizationId, lastReadAt: now },
      update: { organizationId, lastReadAt: now },
    });
  }

  /** Lien temporaire vers la photo d'un message (les deux organisations, sous RLS). */
  async photoLink(
    where: Where,
    messageId: string,
  ): Promise<{ url: string; expires_at: string }> {
    const message = await this.prisma.client.serviceRequestMessage.findFirst({
      where: { id: messageId, ...where, fileId: { not: null } },
      select: { fileId: true },
    });
    if (!message?.fileId) throw PHOTO_NOT_FOUND();
    const link = await this.files.signedUrl(message.fileId);
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  // ------------------------------------------------------------------ interne

  private async conversation(
    where: Where,
    open: boolean,
    access: OrganizationAccess,
    userId: string,
    reader: { serviceRequestId: string; side: MessageSide },
  ): Promise<ConversationDto> {
    const read = await this.prisma.client.messageRead.findUnique({
      where: {
        serviceRequestId_userId: {
          serviceRequestId: reader.serviceRequestId,
          userId,
        },
      },
      select: { lastReadAt: true },
    });
    const [rows, total, unread] = await Promise.all([
      this.prisma.client.serviceRequestMessage.findMany({
        where,
        include: MESSAGE_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_LISTED_MESSAGES,
      }),
      this.prisma.client.serviceRequestMessage.count({ where }),
      // Non lus : messages de l'autre côté reçus après la dernière lecture (tous, si jamais lue)
      this.prisma.client.serviceRequestMessage.count({
        where: {
          ...where,
          authorSide: { not: reader.side },
          ...(read ? { createdAt: { gt: read.lastReadAt } } : {}),
        },
      }),
    ]);
    return {
      open,
      allowed_actions: conversationActions(
        open,
        access.permissions.has(MESSAGE_SEND),
      ),
      items: rows.reverse().map((row) => toDto(row, userId)),
      total,
      unread_count: unread,
    };
  }

  private async create(
    assignment: Assignment,
    side: MessageSide,
    userId: string,
    body: string | null | undefined,
    upload: UploadedFileData | undefined,
  ): Promise<MessageRow> {
    const text = body?.trim() || null;
    const hasFile = Boolean(upload);
    if (!text && !hasFile)
      throw invalid('Écrivez un message ou joignez une photo', 'message_empty');
    const contact = text ? contactDetailsIn(text) : null;
    if (contact)
      throw invalid(
        `${CONTACT_REFUSAL[contact]} : les échanges restent sur la plateforme`,
        'message_contact_details',
      );
    if (
      upload?.buffer.length &&
      !detectFileType(upload.buffer)?.startsWith('image/')
    )
      throw invalid(
        'Seules les photos sont acceptées : JPEG, PNG, WebP ou HEIC',
        'unsupported_file_type',
      );
    const author = await this.prisma.client.user.findUniqueOrThrow({
      where: { id: userId },
      select: { firstName: true },
    });
    const ownerOrganizationId =
      side === 'CUSTOMER'
        ? assignment.organizationId
        : assignment.technicianOrganizationId;
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        let fileId: string | null = null;
        if (hasFile) {
          const photos = await tx.serviceRequestMessage.count({
            where: { assignmentId: assignment.id, fileId: { not: null } },
          });
          if (photos >= MAX_MESSAGE_PHOTOS)
            throw new ApiException(
              HttpStatus.CONFLICT,
              `${MAX_MESSAGE_PHOTOS} photos au plus par conversation`,
              'too_many_photos',
            );
          fileId = (
            await this.files.store(tx, ownerOrganizationId, userId, upload, {
              ephemeral: true,
            })
          ).id;
        }
        return tx.serviceRequestMessage.create({
          data: {
            organizationId: assignment.organizationId,
            serviceRequestId: assignment.serviceRequestId,
            assignmentId: assignment.id,
            technicianOrganizationId: assignment.technicianOrganizationId,
            authorUserId: userId,
            authorSide: side,
            authorFirstName: author.firstName,
            body: text,
            fileId,
          },
          include: MESSAGE_INCLUDE,
        });
      });
    } catch (error) {
      // Désistement pendant l'envoi : la RLS refuse l'écriture
      if (error instanceof ApiException) throw error;
      const current = await this.assignments.find(assignment.id);
      if (!isOpen(current)) throw CONVERSATION_CLOSED();
      throw error;
    }
  }

  /** Notification à l'autre côté ; un échec n'annule pas l'envoi. */
  private async notify(
    recipientId: string,
    authorId: string,
    row: MessageRow,
    { link }: { link: string },
  ): Promise<void> {
    if (recipientId === authorId) return;
    try {
      const recipient = await this.prisma.client.user.findUniqueOrThrow({
        where: { id: recipientId },
        select: { id: true, email: true, firstName: true },
      });
      await this.notifications.notify(recipient, {
        type: 'message.created',
        title: 'Nouveau message',
        body: notificationBody(row.authorFirstName, row.body),
        link,
        data: {
          service_request_id: row.serviceRequestId,
          assignment_id: row.assignmentId,
          message_id: row.id,
        },
        dedupeKey: messageNotificationKey(
          row.assignmentId,
          recipientId,
          row.createdAt,
        ),
      });
    } catch (error) {
      this.logger.error(
        `Notification message.created non créée : ${(error as Error).message}`,
      );
    }
  }
}

function toDto(row: MessageRow, userId: string): MessageDto {
  return {
    id: row.id,
    assignment_id: row.assignmentId,
    author_side: row.authorSide,
    author_first_name: row.authorFirstName,
    mine: row.authorUserId === userId,
    body: row.body,
    photo: row.file
      ? {
          original_name: row.file.originalName,
          mime_type: row.file.mimeType,
          size_bytes: row.file.sizeBytes,
          expired: row.file.purgedAt !== null,
        }
      : null,
    created_at: row.createdAt.toISOString(),
  };
}
