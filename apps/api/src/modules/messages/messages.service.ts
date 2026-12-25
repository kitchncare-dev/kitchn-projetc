import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Assignment, Prisma } from '../../generated/prisma/client.js';
import { AssignmentsService } from '../dispatch/assignments.service.js';
import { detectFileType } from '../files/file-type.js';
import type { Tx } from '../../core/database/transaction.js';
import type {
  PrepareVideoDto,
  VideoUploadDto,
} from '../files/dto/video.dto.js';
import {
  FilesService,
  MEDIA_STATE_SELECT,
  mediaState,
  type UploadedFileData,
} from '../files/files.service.js';
import {
  MAX_CONVERSATION_VIDEOS,
  VIDEO_MAX_DURATION_S,
} from '../files/video-config.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import { OUT_OF_SCOPE } from '../organizations/organization-access.service.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import type {
  ConversationDto,
  MessageDto,
  UnreadMessagesDto,
} from './dto/message.dto.js';
import {
  CONTACT_REFUSAL,
  contactDetailsIn,
  conversationActions,
  INCREMENTAL_OVERLAP_MS,
  MAX_LISTED_MESSAGES,
  MAX_MESSAGE_PHOTOS,
  messageNotificationKey,
  notificationBody,
  PHONE_HOLD_MS,
  SPLIT_PHONE_MESSAGES,
  SPLIT_PHONE_WINDOW_MS,
  type MessageSide,
} from './message-rules.js';
import {
  hasPhoneFragment,
  splitPhone,
  type SplitPhone,
} from './spoken-phone.js';
import { ChangePublisher } from '../../core/events/change-publisher.js';

export const MESSAGE_SEND = 'message.send';

const MESSAGE_INCLUDE = {
  file: {
    select: {
      originalName: true,
      mimeType: true,
      sizeBytes: true,
      ...MEDIA_STATE_SELECT,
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
type Hold = Prisma.MessageHoldGetPayload<object>;
/** Résultat d'un envoi : le message parti, ou retenu (visible de son auteur seul). */
type Created = { sent: MessageRow } | { held: Hold };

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
 * Un message qui poursuit peut-être un numéro de téléphone est retenu 30 s (message_holds) ; si le numéro se
 * complète, les morceaux déjà partis mais pas encore lus sont retirés (withdrawn_at).
 * Seul module qui écrit dans service_request_messages et message_holds.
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
    private readonly changes: ChangePublisher,
  ) {}

  // ------------------------------------------------------------------ restaurateur

  /** Conversation d'une demande : tous ses messages (affectations successives comprises). */
  async forRequest(
    access: OrganizationAccess,
    serviceRequestId: string,
    userId: string,
    after?: string,
  ): Promise<ConversationDto> {
    const open =
      await this.assignments.openConversationForRequest(serviceRequestId);
    return this.conversation(
      { serviceRequestId },
      Boolean(open),
      access,
      userId,
      { serviceRequestId, side: 'CUSTOMER' },
      after,
    );
  }

  /** Non lus d'une demande pour un membre de l'organisation cliente (accès déjà vérifié). */
  async unreadForRequest(
    serviceRequestId: string,
    userId: string,
  ): Promise<UnreadMessagesDto> {
    return {
      unread_count: await this.unread({ serviceRequestId }, userId, {
        serviceRequestId,
        side: 'CUSTOMER',
      }),
    };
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
    const created = await this.create(assignment, 'CUSTOMER', userId, body, {
      upload,
    });
    if ('held' in created) return heldDto(created.held);
    await this.notify(assignment.technicianUserId, userId, created.sent, {
      link: `/technicien/affectations/${assignment.id}#conversation`,
    });
    return toDto(created.sent, userId);
  }

  /** Vidéo d'un membre de l'organisation cliente (ADR 0026) : prépare l'envoi direct au stockage. */
  async prepareVideoAsCustomer(
    serviceRequestId: string,
    userId: string,
    input: PrepareVideoDto,
  ): Promise<VideoUploadDto> {
    const assignment =
      await this.assignments.openConversationForRequest(serviceRequestId);
    if (!assignment) throw CONVERSATION_CLOSED();
    return this.prepareVideo(assignment, 'CUSTOMER', userId, input);
  }

  /** Fin d'envoi d'une vidéo du côté client : le message est créé, la vidéo part en conversion. */
  async sendVideoAsCustomer(
    serviceRequestId: string,
    userId: string,
    fileId: string,
    body: string | null | undefined,
  ): Promise<MessageDto> {
    const assignment =
      await this.assignments.openConversationForRequest(serviceRequestId);
    if (!assignment) throw CONVERSATION_CLOSED();
    const created = await this.create(assignment, 'CUSTOMER', userId, body, {
      videoFileId: fileId,
    });
    await this.files.launchVideoConversion('message');
    if ('held' in created) return heldDto(created.held);
    await this.notify(assignment.technicianUserId, userId, created.sent, {
      link: `/technicien/affectations/${assignment.id}#conversation`,
    });
    return toDto(created.sent, userId);
  }

  // ------------------------------------------------------------------ technicien

  /** Conversation d'une affectation (organisation du technicien), lisible après la clôture. */
  async forAssignment(
    access: OrganizationAccess,
    assignmentId: string,
    userId: string,
    after?: string,
  ): Promise<ConversationDto> {
    const assignment = await this.assignments.find(assignmentId);
    return this.conversation(
      { assignmentId },
      isOpen(assignment),
      access,
      userId,
      { serviceRequestId: assignment.serviceRequestId, side: 'TECHNICIAN' },
      after,
    );
  }

  /** Non lus d'une affectation pour un membre de l'organisation du technicien. */
  async unreadForAssignment(
    assignmentId: string,
    userId: string,
  ): Promise<UnreadMessagesDto> {
    const { serviceRequestId } = await this.assignments.find(assignmentId);
    return {
      unread_count: await this.unread({ assignmentId }, userId, {
        serviceRequestId,
        side: 'TECHNICIAN',
      }),
    };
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
    const recipientId = await this.technicianRecipient(assignment);
    const created = await this.create(assignment, 'TECHNICIAN', userId, body, {
      upload,
    });
    if ('held' in created) return heldDto(created.held);
    await this.notify(recipientId, userId, created.sent, {
      link: `/demandes/${assignment.serviceRequestId}#conversation`,
    });
    return toDto(created.sent, userId);
  }

  /** Vidéo d'un membre de l'organisation du technicien (ADR 0026) : prépare l'envoi direct au stockage. */
  async prepareVideoAsTechnician(
    assignmentId: string,
    userId: string,
    input: PrepareVideoDto,
  ): Promise<VideoUploadDto> {
    const assignment = await this.assignments.find(assignmentId);
    if (!isOpen(assignment)) throw CONVERSATION_CLOSED();
    return this.prepareVideo(assignment, 'TECHNICIAN', userId, input);
  }

  /** Fin d'envoi d'une vidéo du côté technicien : le message est créé, la vidéo part en conversion. */
  async sendVideoAsTechnician(
    assignmentId: string,
    userId: string,
    fileId: string,
    body: string | null | undefined,
  ): Promise<MessageDto> {
    const assignment = await this.assignments.find(assignmentId);
    if (!isOpen(assignment)) throw CONVERSATION_CLOSED();
    const recipientId = await this.technicianRecipient(assignment);
    const created = await this.create(assignment, 'TECHNICIAN', userId, body, {
      videoFileId: fileId,
    });
    await this.files.launchVideoConversion('message');
    if ('held' in created) return heldDto(created.held);
    await this.notify(recipientId, userId, created.sent, {
      link: `/demandes/${assignment.serviceRequestId}#conversation`,
    });
    return toDto(created.sent, userId);
  }

  /** Destinataire côté client : après la clôture, la demande n'est plus lisible par le technicien, son créateur l'est. */
  private async technicianRecipient(assignment: Assignment): Promise<string> {
    const recipientId =
      assignment.status === 'ACTIVE'
        ? (await this.requests.findAssigned([assignment.serviceRequestId]))[0]
            ?.createdById
        : await this.assignments.completedRequestCreator(assignment.id);
    if (!recipientId) throw OUT_OF_SCOPE('assignment');
    return recipientId;
  }

  // ------------------------------------------------------------------ messages retenus

  /**
   * Fait partir un message retenu, au nom de son auteur (contexte posé par MessageHoldsService) ; `false` si un
   * message suivant l'a bloqué entre-temps. ApiException : l'auteur ne peut plus écrire dans cette conversation.
   */
  async releaseHold(hold: Hold): Promise<boolean> {
    const assignment = await this.assignments.find(hold.assignmentId);
    if (!isOpen(assignment)) throw CONVERSATION_CLOSED();
    const customer = hold.authorSide === 'CUSTOMER';
    const recipientId = customer
      ? assignment.technicianUserId
      : await this.technicianRecipient(assignment);
    const row = await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.messageHold.updateMany({
        where: { id: hold.id, status: 'PENDING' },
        data: { status: 'RELEASED', body: null },
      });
      if (!count) return null;
      // Même identifiant : l'écran de l'auteur remplace le message en attente. Date du départ : non lu pour l'autre
      return tx.serviceRequestMessage.create({
        data: {
          id: hold.id,
          organizationId: hold.organizationId,
          serviceRequestId: hold.serviceRequestId,
          assignmentId: hold.assignmentId,
          technicianOrganizationId: hold.technicianOrganizationId,
          authorUserId: hold.authorUserId,
          authorSide: hold.authorSide,
          authorFirstName: hold.authorFirstName,
          body: hold.body,
        },
        include: MESSAGE_INCLUDE,
      });
    });
    if (!row) return false;
    await this.notify(recipientId, hold.authorUserId, row, {
      link: customer
        ? `/technicien/affectations/${assignment.id}#conversation`
        : `/demandes/${assignment.serviceRequestId}#conversation`,
    });
    return true;
  }

  /**
   * Numéro de téléphone découpé en plusieurs messages : ce texte en poursuit-il un, ou l'achève-t-il ? Relit les
   * derniers messages de la personne dans cette conversation, partis ou en attente. Verrou : deux envois simultanés
   * se voient l'un l'autre.
   */
  private async splitPhoneIn(
    tx: Tx,
    assignmentId: string,
    userId: string,
    text: string | null,
  ): Promise<{ status: SplitPhone['status']; sentIds: string[] }> {
    if (!text || !hasPhoneFragment(text)) return { status: null, sentIds: [] };
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`message_holds:${assignmentId}:${userId}`}))`;
    const query = {
      where: {
        assignmentId,
        authorUserId: userId,
        body: { not: null },
        createdAt: { gte: new Date(Date.now() - SPLIT_PHONE_WINDOW_MS) },
      },
      orderBy: { createdAt: 'desc' },
      take: SPLIT_PHONE_MESSAGES,
      select: { id: true, body: true, createdAt: true },
    } as const;
    const sent = await tx.serviceRequestMessage.findMany(query);
    const held = await tx.messageHold.findMany({
      ...query,
      where: { ...query.where, status: 'PENDING' },
    });
    const previous = [
      ...sent.map((message) => ({ ...message, sent: true })),
      ...held.map((message) => ({ ...message, sent: false })),
    ].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const { status, parts } = splitPhone(
      previous.map(({ body }) => body ?? ''),
      text,
    );
    return {
      status,
      sentIds: parts.flatMap((rank) => {
        const part = previous[rank];
        return part?.sent ? [part.id] : [];
      }),
    };
  }

  /**
   * Retire les morceaux déjà partis que personne n'a encore lus de l'autre côté ; lus, ils restent (trop tard).
   * Une photo n'est jamais retirée. Renvoie les identifiants retirés.
   */
  private async withdraw(
    tx: Tx,
    assignmentId: string,
    side: MessageSide,
    ids: string[],
  ): Promise<string[]> {
    if (!ids.length) return [];
    const [read] = await tx.$queryRaw<{ at: Date | null }[]>`
      SELECT app.conversation_read_at(${assignmentId}::uuid, ${side}) AS at`;
    const where = {
      id: { in: ids },
      fileId: null,
      withdrawnAt: null,
      ...(read?.at ? { createdAt: { gt: read.at } } : {}),
    };
    const unread = await tx.serviceRequestMessage.findMany({
      where,
      select: { id: true },
    });
    await tx.serviceRequestMessage.updateMany({
      where,
      data: { withdrawnAt: new Date() },
    });
    return unread.map(({ id }) => id);
  }

  /** Après un numéro complété : la notification qui citait un message retiré disparaît, les écrans se relisent. */
  private async announceWithdrawal(
    assignment: Assignment,
    side: MessageSide,
    ids: string[],
  ): Promise<void> {
    if (!ids.length) return;
    try {
      const recipientId =
        side === 'CUSTOMER'
          ? assignment.technicianUserId
          : await this.technicianRecipient(assignment);
      await this.notifications.withdrawMessages(recipientId, ids);
    } catch (error) {
      this.logger.error(
        `Notification d'un message retiré non supprimée : ${(error as Error).message}`,
      );
    }
    await this.changes.conversationChanged(assignment.serviceRequestId);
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
    variant?: 'poster',
  ): Promise<{ url: string; expires_at: string }> {
    const message = await this.prisma.client.serviceRequestMessage.findFirst({
      where: { id: messageId, ...where, fileId: { not: null } },
      select: {
        fileId: true,
        organizationId: true,
        technicianOrganizationId: true,
      },
    });
    if (!message?.fileId) throw PHOTO_NOT_FOUND();
    const link = await this.files.signedUrl(message.fileId, {
      variant,
      reader:
        'assignmentId' in where
          ? message.technicianOrganizationId
          : message.organizationId,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  // ------------------------------------------------------------------ interne

  private async conversation(
    where: Where,
    open: boolean,
    access: OrganizationAccess,
    userId: string,
    reader: { serviceRequestId: string; side: MessageSide },
    after?: string,
  ): Promise<ConversationDto> {
    const known = after
      ? await this.prisma.client.serviceRequestMessage.findFirst({
          where: { ...where, id: after },
          select: { createdAt: true },
        })
      : null;
    const since = known
      ? {
          createdAt: {
            gte: new Date(known.createdAt.getTime() - INCREMENTAL_OVERLAP_MS),
          },
        }
      : {};
    const visible = { ...where, withdrawnAt: null };
    const [rows, total, unread, held, withdrawn] = await Promise.all([
      this.prisma.client.serviceRequestMessage.findMany({
        where: { ...visible, ...since },
        include: MESSAGE_INCLUDE,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: MAX_LISTED_MESSAGES,
      }),
      this.prisma.client.serviceRequestMessage.count({ where: visible }),
      this.unread(where, userId, reader),
      this.prisma.client.messageHold.findMany({
        where: { ...where, authorUserId: userId, status: 'PENDING' },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.client.serviceRequestMessage.findMany({
        where: { ...where, withdrawnAt: { not: null } },
        select: { id: true },
      }),
    ]);
    return {
      open,
      allowed_actions: conversationActions(
        open,
        access.permissions.has(MESSAGE_SEND),
      ),
      items: rows.reverse().map((row) => toDto(row, userId)),
      held: held.map(heldDto),
      withdrawn: withdrawn.map(({ id }) => id),
      total,
      unread_count: unread,
    };
  }

  /** Non lus : messages de l'autre côté reçus après la dernière lecture (tous, si jamais lue). */
  private async unread(
    where: Where,
    userId: string,
    reader: { serviceRequestId: string; side: MessageSide },
  ): Promise<number> {
    const read = await this.prisma.client.messageRead.findUnique({
      where: {
        serviceRequestId_userId: {
          serviceRequestId: reader.serviceRequestId,
          userId,
        },
      },
      select: { lastReadAt: true },
    });
    return this.prisma.client.serviceRequestMessage.count({
      where: {
        ...where,
        withdrawnAt: null,
        authorSide: { not: reader.side },
        ...(read ? { createdAt: { gt: read.lastReadAt } } : {}),
      },
    });
  }

  /** Organisation propriétaire des fichiers d'un côté de la conversation. */
  private ownerOrganization(assignment: Assignment, side: MessageSide): string {
    return side === 'CUSTOMER'
      ? assignment.organizationId
      : assignment.technicianOrganizationId;
  }

  private async prepareVideo(
    assignment: Assignment,
    side: MessageSide,
    userId: string,
    input: PrepareVideoDto,
  ): Promise<VideoUploadDto> {
    this.files.assertVideoEnabled();
    const { file, uploadUrl } = await this.prisma.client.$transaction(
      async (tx) => {
        await this.assertVideoRoom(tx, assignment.id);
        return this.files.prepareVideo(
          tx,
          this.ownerOrganization(assignment, side),
          userId,
          {
            fileName: input.file_name,
            contentType: input.content_type,
            sizeBytes: input.size_bytes,
          },
        );
      },
    );
    return {
      upload_id: file.id,
      upload_url: uploadUrl,
      max_duration_s: VIDEO_MAX_DURATION_S,
    };
  }

  /** 10 vidéos au plus par conversation (ADR 0026), en plus de la limite des photos. */
  private async assertVideoRoom(tx: Tx, assignmentId: string): Promise<void> {
    const videos = await tx.serviceRequestMessage.count({
      where: { assignmentId, file: { mimeType: 'video/mp4' } },
    });
    if (videos >= MAX_CONVERSATION_VIDEOS)
      throw new ApiException(
        HttpStatus.CONFLICT,
        `${MAX_CONVERSATION_VIDEOS} vidéos au plus par conversation`,
        'too_many_videos',
      );
  }

  private async create(
    assignment: Assignment,
    side: MessageSide,
    userId: string,
    body: string | null | undefined,
    media: { upload?: UploadedFileData; videoFileId?: string },
  ): Promise<Created> {
    const { upload, videoFileId } = media;
    const text = body?.trim() || null;
    const hasFile = Boolean(upload) || Boolean(videoFileId);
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
    const ownerOrganizationId = this.ownerOrganization(assignment, side);
    const prepared =
      upload && !videoFileId ? await this.files.prepare(upload) : null;
    try {
      const created = await this.prisma.client.$transaction(
        async (tx): Promise<Created | { withdrawn: string[] }> => {
          const { status: split, sentIds } = await this.splitPhoneIn(
            tx,
            assignment.id,
            userId,
            text,
          );
          if (split === 'complete') {
            // Les morceaux en attente ne partiront jamais ; l'erreur est renvoyée une fois ce blocage enregistré
            await tx.messageHold.updateMany({
              where: {
                assignmentId: assignment.id,
                authorUserId: userId,
                status: 'PENDING',
              },
              data: { status: 'BLOCKED', body: null },
            });
            return {
              withdrawn: await this.withdraw(tx, assignment.id, side, sentIds),
            };
          }
          const data = {
            organizationId: assignment.organizationId,
            serviceRequestId: assignment.serviceRequestId,
            assignmentId: assignment.id,
            technicianOrganizationId: assignment.technicianOrganizationId,
            authorUserId: userId,
            authorSide: side,
            authorFirstName: author.firstName,
          };
          if (split === 'partial') {
            const held = await tx.messageHold.create({
              data: {
                ...data,
                body: text,
                heldUntil: new Date(Date.now() + PHONE_HOLD_MS),
              },
            });
            // Une photo ou une vidéo part tout de suite, sans sa légende
            if (!hasFile) return { held };
          }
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
            if (videoFileId) {
              await this.assertVideoRoom(tx, assignment.id);
              const video = await this.files.receiveVideo(
                tx,
                videoFileId,
                userId,
              );
              // Préparée pour ce côté de la conversation seulement
              if (video.organizationId !== ownerOrganizationId)
                throw new ApiException(
                  HttpStatus.NOT_FOUND,
                  'Vidéo introuvable',
                  'video_not_found',
                );
              fileId = video.id;
            } else if (prepared) {
              fileId = (
                await this.files.store(
                  tx,
                  ownerOrganizationId,
                  userId,
                  prepared,
                  {
                    ephemeral: true,
                  },
                )
              ).id;
            }
          }
          const sent = await tx.serviceRequestMessage.create({
            data: { ...data, body: split === 'partial' ? null : text, fileId },
            include: MESSAGE_INCLUDE,
          });
          return { sent };
        },
      );
      if ('withdrawn' in created) {
        await this.announceWithdrawal(assignment, side, created.withdrawn);
        throw invalid(
          created.withdrawn.length
            ? 'Vos derniers messages forment un numéro de téléphone : ceux qui n’étaient pas encore lus ont été retirés, les échanges restent sur la plateforme'
            : 'Vos derniers messages forment un numéro de téléphone : la suite n’a pas été envoyée, les échanges restent sur la plateforme',
          'message_contact_details',
        );
      }
      return created;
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

/** Message en attente, renvoyé à son auteur seul. */
function heldDto(hold: Hold): MessageDto {
  return {
    id: hold.id,
    assignment_id: hold.assignmentId,
    author_side: hold.authorSide,
    author_first_name: hold.authorFirstName,
    mine: true,
    body: hold.body,
    photo: null,
    created_at: hold.createdAt.toISOString(),
    held_until: hold.heldUntil.toISOString(),
  };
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
          ...mediaState(row.file),
        }
      : null,
    created_at: row.createdAt.toISOString(),
    held_until: null,
  };
}
