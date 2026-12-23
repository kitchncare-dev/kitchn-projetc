import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type {
  Prisma,
  ServiceRequestStatus,
  ServiceRequestUrgency,
} from '../../generated/prisma/client.js';
import { toEquipmentDto } from '../equipment/equipment.mapper.js';
import { EquipmentService } from '../equipment/equipment.service.js';
import { PricingService } from '../pricing/pricing.service.js';
import type { TravelFeeQuote } from '../pricing/travel-fee.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import type {
  PrepareVideoDto,
  VideoUploadDto,
} from '../files/dto/video.dto.js';
import {
  MAX_REQUEST_VIDEOS,
  VIDEO_MAX_DURATION_S,
} from '../files/video-config.js';
import {
  NotificationsService,
  type NotificationInput,
} from '../notifications/notifications.service.js';
import {
  OrganizationAccessService,
  OUT_OF_SCOPE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import type {
  CancelServiceRequestDto,
  CreateServiceRequestDto,
  RequestDownloadLinkDto,
  ServiceRequestAttachmentDto,
  ServiceRequestDto,
  ServiceRequestQueryDto,
  ServiceRequestSummaryDto,
  StatusHistoryEntryDto,
  UpdateServiceRequestDto,
} from './dto/service-request.dto.js';
import { PHASE_STATUSES } from './dto/service-request.dto.js';
import {
  allowedActions,
  DETAIL_INCLUDE,
  equipmentDisplayName,
  increasedFee,
  SUMMARY_INCLUDE,
  technicianLate,
  toAttachmentDto,
  toDetailDto,
  toHistoryDto,
  toSummaryDto,
  type DetailRow,
} from './service-request.mapper.js';

/** Ce que voit le technicien affecté d'une demande (jamais l'adresse e-mail du client). */
const ASSIGNED_SELECT = {
  id: true,
  organizationId: true,
  status: true,
  urgency: true,
  scheduledFor: true,
  description: true,
  equipmentId: true,
  equipmentSnapshot: true,
  establishmentSnapshot: true,
  travelFeeCents: true,
  currency: true,
  createdById: true,
  attachments: DETAIL_INCLUDE.attachments,
} satisfies Prisma.ServiceRequestSelect;
export type AssignedRequestRow = Prisma.ServiceRequestGetPayload<{
  select: typeof ASSIGNED_SELECT;
}>;

/** Pièces jointes actives au plus par demande (limite technique, comme les 10 Mo par fichier). */
export const MAX_ATTACHMENTS = 10;

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

const NOT_EDITABLE = () =>
  conflict(
    'Seul un brouillon peut être modifié : la demande a déjà été envoyée ou annulée',
    'request_not_editable',
  );

const NO_PRICE_INCREASE = () =>
  conflict(
    'Aucune relance plus chère n’est proposée pour cette demande',
    'no_price_increase_proposed',
  );

const ATTACHMENT_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Pièce jointe introuvable',
    'attachment_not_found',
  );

const OPEN_REQUEST_EXISTS = () =>
  conflict(
    'Une demande est déjà en cours pour cet équipement : la terminer ou l’annuler avant d’en créer une autre',
    'equipment_has_open_request',
  );

/** Erreur d'unicité Prisma (deux demandes ouvertes créées en même temps). */
const isUniqueViolation = (error: unknown) =>
  (error as { code?: string } | null)?.code === 'P2002';

/** Montant lisible : 4200 → « 42,00 € ». */
const formatEuros = (cents: number) =>
  `${(cents / 100).toFixed(2).replace('.', ',')} €`;

/** Statuts depuis lesquels une demande peut être annulée (F13 A : aucun technicien n'est encore engagé). */
const CANCELLABLE: ServiceRequestStatus[] = [
  'DRAFT',
  'SUBMITTED',
  'NO_TECHNICIAN',
];

/** Fonction appelée après un événement d'une demande (diffusion, F14). */
export type RequestListener = (serviceRequestId: string) => Promise<void>;

/** Délai minimal d'une demande planifiée (R04). */
export const SCHEDULE_MIN_HOURS = 24;
/** Horizon maximal d'une demande planifiée (R04 ; les demandes récurrentes viendront à part). */
export const SCHEDULE_MAX_DAYS = 30;

/** Urgence et date planifiée cohérentes (R04) : date et heure futures pour une demande planifiée, aucune sinon. */
export function checkSchedule(
  urgency: ServiceRequestUrgency,
  scheduledFor: Date | null,
  now: Date,
): void {
  if (urgency !== 'SCHEDULED') {
    if (scheduledFor)
      throw invalid(
        'Une date ne se donne que pour une demande planifiée (urgency = SCHEDULED)',
        'scheduled_for_not_allowed',
      );
    return;
  }
  if (!scheduledFor)
    throw invalid(
      'Une demande planifiée exige une date et une heure (scheduled_for)',
      'scheduled_for_required',
    );
  if (scheduledFor.getTime() <= now.getTime())
    throw invalid(
      'La date et l’heure de la demande planifiée doivent être dans le futur',
      'scheduled_for_in_past',
    );
  // R04 (2026-12-10) : au moins 24 h à l'avance, au plus 30 jours
  if (scheduledFor.getTime() < now.getTime() + SCHEDULE_MIN_HOURS * 3_600_000)
    throw invalid(
      `Une demande planifiée se prévoit au moins ${SCHEDULE_MIN_HOURS} h à l’avance`,
      'scheduled_for_too_soon',
    );
  if (scheduledFor.getTime() > now.getTime() + SCHEDULE_MAX_DAYS * 86_400_000)
    throw invalid(
      `Une demande planifiée se prévoit au plus ${SCHEDULE_MAX_DAYS} jours à l’avance`,
      'scheduled_for_too_far',
    );
}

/**
 * Demandes d'intervention (F13 A) : création en brouillon sur exactement un équipement de l'établissement, pièces
 * jointes, envoi (demande figée : copies de l'équipement et de l'établissement), annulation, historique des statuts.
 * Seul module qui écrit dans service_requests, service_request_attachments et service_request_status_history.
 * L'accès (organisation, établissement, permission) est vérifié avant par OrganizationAccessGuard.
 */
@Injectable()
export class ServiceRequestsService {
  private readonly logger = new Logger(ServiceRequestsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
    private readonly equipment: EquipmentService,
    private readonly files: FilesService,
    private readonly notifications: NotificationsService,
    private readonly pricing: PricingService,
  ) {}

  // ------------------------------------------------------------------ lecture

  async list(
    access: OrganizationAccess,
    userId: string,
    query: ServiceRequestQueryDto,
    page: Page,
  ): Promise<Paginated<ServiceRequestSummaryDto>> {
    const establishments = await this.access.accessibleEstablishmentIds(
      access,
      userId,
    );
    const where: Prisma.ServiceRequestWhereInput = {
      organizationId: access.organization.id,
      deletedAt: null,
      status: query.phase
        ? {
            in: PHASE_STATUSES[query.phase].filter(
              (status) => !query.status || status === query.status,
            ),
          }
        : query.status,
      urgency: query.urgency,
      equipmentId: query.equipment_id,
      createdAt: {
        gte: query.created_from ? new Date(query.created_from) : undefined,
        lt: query.created_to ? new Date(query.created_to) : undefined,
      },
      AND: [
        establishments ? { establishmentId: { in: establishments } } : {},
        query.establishment_id
          ? { establishmentId: query.establishment_id }
          : {},
      ],
    };
    const [items, total] = await Promise.all([
      this.prisma.client.serviceRequest.findMany({
        where,
        include: SUMMARY_INCLUDE,
        // Clôturées : la dernière modifiée d'abord (la clôture est la dernière écriture d'une demande)
        orderBy:
          query.phase === 'CLOSED'
            ? [{ updatedAt: 'desc' }, { id: 'desc' }]
            : [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.serviceRequest.count({ where }),
    ]);
    return {
      items: items.map((item) =>
        toSummaryDto(
          item,
          this.actionsFor(access, item.status, item.priceIncreaseStatus),
        ),
      ),
      total,
    };
  }

  /** Demandes terminées d'une organisation créées par un utilisateur, modifiées depuis `since` (avis à donner). */
  async completedCreatedBy(
    organizationId: string,
    userId: string,
    since: Date,
  ): Promise<string[]> {
    const rows = await this.prisma.client.serviceRequest.findMany({
      where: {
        organizationId,
        createdById: userId,
        status: 'COMPLETED',
        deletedAt: null,
        updatedAt: { gte: since },
      },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async get(
    access: OrganizationAccess,
    id: string,
  ): Promise<ServiceRequestDto> {
    const request = await this.find(id);
    return toDetailDto(
      request,
      this.actionsFor(
        access,
        request.status,
        request.priceIncreaseStatus,
        technicianLate(request.assignments[0], new Date()),
      ),
    );
  }

  async statusHistory(id: string): Promise<StatusHistoryEntryDto[]> {
    await this.find(id);
    const entries =
      await this.prisma.client.serviceRequestStatusHistory.findMany({
        where: { serviceRequestId: id },
        orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }],
      });
    return entries.map(toHistoryDto);
  }

  // ------------------------------------------------------------------ brouillon

  async create(
    access: OrganizationAccess,
    establishmentId: string,
    input: CreateServiceRequestDto,
    userId: string,
  ): Promise<ServiceRequestDto> {
    const establishment = await this.activeEstablishment(establishmentId);
    await this.usableEquipment(input.equipment_id, establishmentId);
    // Zone non desservie : refusée dès le brouillon
    await this.pricing.quote(establishment, input.urgency);
    const scheduledFor = input.scheduled_for
      ? new Date(input.scheduled_for)
      : null;
    checkSchedule(input.urgency, scheduledFor, new Date());
    await this.ensureNoOpenRequest(input.equipment_id);

    const id = await this.prisma.client
      .$transaction(async (tx) => {
        const created = await tx.serviceRequest.create({
          data: {
            organizationId: access.organization.id,
            establishmentId,
            equipmentId: input.equipment_id,
            urgency: input.urgency,
            scheduledFor,
            description: input.description,
            createdById: userId,
          },
          select: { id: true, organizationId: true },
        });
        await this.addHistory(tx, created, null, 'DRAFT', userId);
        return created.id;
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error) ? OPEN_REQUEST_EXISTS() : error;
      });
    return this.get(access, id);
  }

  async update(
    access: OrganizationAccess,
    id: string,
    input: UpdateServiceRequestDto,
  ): Promise<ServiceRequestDto> {
    const current = await this.find(id);
    if (current.status !== 'DRAFT') throw NOT_EDITABLE();
    if (input.equipment_id && input.equipment_id !== current.equipmentId) {
      await this.usableEquipment(input.equipment_id, current.establishmentId);
      await this.ensureNoOpenRequest(input.equipment_id);
    }

    const urgency = input.urgency ?? current.urgency;
    // Passer à « urgente » ou « normale » sans préciser de date efface la date planifiée
    const scheduledFor =
      input.scheduled_for !== undefined
        ? input.scheduled_for === null
          ? null
          : new Date(input.scheduled_for)
        : urgency === 'SCHEDULED'
          ? current.scheduledFor
          : null;
    checkSchedule(urgency, scheduledFor, new Date());

    const { count } = await this.prisma.client.serviceRequest
      .updateMany({
        where: { id, status: 'DRAFT' },
        data: {
          equipmentId: input.equipment_id,
          urgency,
          scheduledFor,
          description: input.description,
        },
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error) ? OPEN_REQUEST_EXISTS() : error;
      });
    if (count !== 1) throw NOT_EDITABLE();
    return this.get(access, id);
  }

  async addAttachment(
    id: string,
    upload: UploadedFileData | undefined,
    userId: string,
  ): Promise<ServiceRequestAttachmentDto> {
    const request = await this.find(id);
    if (request.status !== 'DRAFT') throw NOT_EDITABLE();
    if (request.attachments.length >= MAX_ATTACHMENTS)
      throw conflict(
        `Une demande compte au plus ${MAX_ATTACHMENTS} photos ou documents`,
        'attachment_limit_reached',
      );
    const prepared = await this.files.prepare(upload);
    const attachment = await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        request.organizationId,
        userId,
        prepared,
        { ephemeral: true },
      );
      return tx.serviceRequestAttachment.create({
        data: {
          organizationId: request.organizationId,
          serviceRequestId: id,
          fileId: file.id,
          createdById: userId,
        },
        include: DETAIL_INCLUDE.attachments.include,
      });
    });
    return toAttachmentDto(attachment);
  }

  /**
   * Vidéo jointe à un brouillon (ADR 0026), étape 1 : session de dépôt direct au stockage. Compte dans les
   * 10 pièces jointes, 3 vidéos au plus.
   */
  async prepareVideo(
    id: string,
    userId: string,
    input: PrepareVideoDto,
  ): Promise<VideoUploadDto> {
    this.files.assertVideoEnabled();
    const request = await this.find(id);
    if (request.status !== 'DRAFT') throw NOT_EDITABLE();
    this.assertAttachmentRoom(request.attachments, true);
    const { file, uploadUrl } = await this.prisma.client.$transaction((tx) =>
      this.files.prepareVideo(tx, request.organizationId, userId, {
        fileName: input.file_name,
        contentType: input.content_type,
        sizeBytes: input.size_bytes,
      }),
    );
    return {
      upload_id: file.id,
      upload_url: uploadUrl,
      max_duration_s: VIDEO_MAX_DURATION_S,
    };
  }

  /** Vidéo jointe à un brouillon, étape 2 : la source est reçue, la pièce jointe créée, la conversion demandée. */
  async completeVideo(
    id: string,
    fileId: string,
    userId: string,
  ): Promise<ServiceRequestAttachmentDto> {
    const request = await this.find(id);
    if (request.status !== 'DRAFT') throw NOT_EDITABLE();
    this.assertAttachmentRoom(request.attachments, true);
    const attachment = await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.receiveVideo(tx, fileId, userId);
      if (file.organizationId !== request.organizationId)
        throw new ApiException(
          HttpStatus.NOT_FOUND,
          'Vidéo introuvable',
          'video_not_found',
        );
      return tx.serviceRequestAttachment.create({
        data: {
          organizationId: request.organizationId,
          serviceRequestId: id,
          fileId: file.id,
          createdById: userId,
        },
        include: DETAIL_INCLUDE.attachments.include,
      });
    });
    await this.files.launchVideoConversion('attachment');
    return toAttachmentDto(attachment);
  }

  private assertAttachmentRoom(
    attachments: { file: { mimeType: string } }[],
    video: boolean,
  ): void {
    if (attachments.length >= MAX_ATTACHMENTS)
      throw conflict(
        `Une demande compte au plus ${MAX_ATTACHMENTS} photos ou documents`,
        'attachment_limit_reached',
      );
    if (
      video &&
      attachments.filter((a) => a.file.mimeType === 'video/mp4').length >=
        MAX_REQUEST_VIDEOS
    )
      throw conflict(
        `Une demande compte au plus ${MAX_REQUEST_VIDEOS} vidéos`,
        'too_many_videos',
      );
  }

  /** Retrait d'une pièce jointe d'un brouillon (le fichier est conservé). */
  async removeAttachment(id: string, attachmentId: string): Promise<void> {
    const request = await this.find(id);
    if (request.status !== 'DRAFT') throw NOT_EDITABLE();
    const { count } =
      await this.prisma.client.serviceRequestAttachment.updateMany({
        where: { id: attachmentId, serviceRequestId: id, archivedAt: null },
        data: { archivedAt: new Date() },
      });
    if (count !== 1) throw ATTACHMENT_NOT_FOUND();
  }

  /** Lien temporaire vers une pièce jointe de la demande. */
  async attachmentLink(
    id: string,
    attachmentId: string,
    options: { side: 'customer' | 'technician'; variant?: 'poster' },
  ): Promise<RequestDownloadLinkDto> {
    const attachment =
      await this.prisma.client.serviceRequestAttachment.findFirst({
        where: { id: attachmentId, serviceRequestId: id, archivedAt: null },
        select: { fileId: true, organizationId: true },
      });
    if (!attachment) throw ATTACHMENT_NOT_FOUND();
    const link = await this.files.signedUrl(attachment.fileId, {
      variant: options.variant,
      reader: options.side === 'customer' ? attachment.organizationId : null,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  /** Photo d'accès copiée dans la fiche figée de l'établissement à l'envoi (les droits sont vérifiés par l'appelant). */
  async accessPhotoLink(id: string): Promise<RequestDownloadLinkDto> {
    const request = await this.find(id);
    const snapshot = (request.establishmentSnapshot ?? {}) as Record<
      string,
      unknown
    >;
    const fileId = snapshot.access_photo_file_id;
    if (typeof fileId !== 'string') {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Aucune photo d’accès pour ce lieu',
        'access_photo_not_found',
      );
    }
    const link = await this.files.signedUrl(fileId, { reader: null });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  /**
   * Technicien de la demande (affectation en cours ou terminée) et position du lieu, pour sa fiche vue par le
   * restaurateur (les droits sont vérifiés par l'appelant). Null : aucun technicien.
   */
  async technicianOf(id: string): Promise<{
    organizationId: string;
    technicianProfileId: string;
    latitude: number | null;
    longitude: number | null;
  } | null> {
    const request = await this.find(id);
    const assignment = request.assignments[0];
    if (!assignment) return null;
    const snapshot = (request.establishmentSnapshot ?? {}) as {
      latitude?: unknown;
      longitude?: unknown;
    };
    const located =
      typeof snapshot.latitude === 'number' &&
      typeof snapshot.longitude === 'number';
    return {
      organizationId: request.organizationId,
      technicianProfileId: assignment.technicianProfileId,
      latitude: located ? (snapshot.latitude as number) : null,
      longitude: located ? (snapshot.longitude as number) : null,
    };
  }

  /** Estimation des frais de déplacement avant de créer la demande (même calcul qu'à l'envoi). */
  async estimate(
    establishmentId: string,
    urgency: ServiceRequestUrgency,
  ): Promise<TravelFeeQuote> {
    return this.pricing.quote(
      await this.activeEstablishment(establishmentId),
      urgency,
    );
  }

  // ------------------------------------------------------------------ statuts

  /**
   * Envoi : vérifie à nouveau l'établissement, l'équipement et la date, puis fige la demande (copies de la fiche
   * de l'équipement et de l'établissement). F13 B y ajoutera le tarif du déplacement ; F14 lancera la diffusion.
   */
  async submit(
    access: OrganizationAccess,
    id: string,
    userId: string,
  ): Promise<ServiceRequestDto> {
    const current = await this.find(id);
    if (current.status !== 'DRAFT') throw NOT_EDITABLE();
    const establishment = await this.activeEstablishment(
      current.establishmentId,
    );
    await this.usableEquipment(current.equipmentId, current.establishmentId);
    checkSchedule(current.urgency, current.scheduledFor, new Date());
    // Frais de déplacement figés au barème en vigueur (F13 B)
    const fee = await this.pricing.quote(establishment, current.urgency);

    const equipmentSnapshot = this.equipmentSnapshot(
      await this.equipment.find(current.equipmentId),
    );
    const establishmentSnapshot = {
      id: establishment.id,
      name: establishment.name,
      address_line1: establishment.addressLine1,
      address_line2: establishment.addressLine2,
      postal_code: establishment.postalCode,
      city: establishment.city,
      country_code: establishment.countryCode,
      contact_name: establishment.contactName,
      contact_phone: establishment.contactPhone,
      access_instructions: establishment.accessInstructions,
      // Photo d'accès figée à l'envoi : lisible par le technicien affecté (politique files_assigned_access_photo)
      access_photo_file_id: establishment.accessPhotoFileId,
      kind: establishment.kind,
      // Position géocodée (F11) : point de départ de la recherche des techniciens (F14)
      ...(await this.coordinates(establishment.id)),
    };

    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.serviceRequest.updateMany({
        where: { id, status: 'DRAFT' },
        data: {
          status: 'SUBMITTED',
          submittedAt: new Date(),
          equipmentSnapshot: equipmentSnapshot as Prisma.InputJsonValue,
          establishmentSnapshot,
          travelFeeCents: fee.travel_fee_cents,
          currency: fee.currency,
          pricingSnapshot: { ...fee },
        },
      });
      if (count !== 1) throw NOT_EDITABLE();
      await this.addHistory(tx, current, 'DRAFT', 'SUBMITTED', userId);
    });

    await this.notifyCreator(current, {
      type: 'service_request.submitted',
      title: 'Demande d’intervention envoyée',
      body: `Votre demande pour « ${equipmentDisplayName(current.equipment)} » (${current.establishment.name}) a bien été envoyée. Frais de déplacement : ${formatEuros(fee.travel_fee_cents)}.`,
      link: `/demandes/${id}`,
      data: {
        service_request_id: id,
        urgency: current.urgency,
        travel_fee_cents: fee.travel_fee_cents,
        currency: fee.currency,
      },
      dedupeKey: `service_request.submitted:${id}`,
      email: true,
    });
    await this.emit(this.dispatchListeners, id);
    return this.get(access, id);
  }

  /**
   * Annulation, gratuite tant qu'aucun technicien n'est engagé (brouillon ou envoyée, F13 A), ou quand le
   * technicien affecté a dépassé son arrivée prévue (R24). Les autres annulations après l'affectation attendent
   * leur barème (R24, à préciser). L'affectation est terminée par le module dispatch (écouteur d'annulation).
   */
  async cancel(
    access: OrganizationAccess,
    id: string,
    input: CancelServiceRequestDto,
    userId: string,
  ): Promise<ServiceRequestDto> {
    const current = await this.find(id);
    const notCancellable = () =>
      conflict(
        'Cette demande ne peut plus être annulée',
        'request_not_cancellable',
      );
    const late =
      current.status === 'ASSIGNED' &&
      technicianLate(current.assignments[0], new Date());
    if (!CANCELLABLE.includes(current.status) && !late) throw notCancellable();
    const from: ServiceRequestStatus[] = late ? ['ASSIGNED'] : CANCELLABLE;
    const reason = input.reason ?? null;

    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.serviceRequest.updateMany({
        where: { id, status: { in: from } },
        data: {
          status: 'CANCELLED',
          cancelledAt: new Date(),
          cancelledById: userId,
          cancelReason: reason,
        },
      });
      if (count !== 1) throw notCancellable();
      await this.addHistory(
        tx,
        current,
        current.status,
        'CANCELLED',
        userId,
        reason,
      );
    });

    await this.emit(this.cancelListeners, id);
    // Le créateur est prévenu si un autre membre annule sa demande
    if (current.createdById !== userId)
      await this.notifyCreator(current, {
        type: 'service_request.cancelled',
        title: 'Demande d’intervention annulée',
        body: `Votre demande pour « ${equipmentDisplayName(current.equipment)} » (${current.establishment.name}) a été annulée par un autre membre.`,
        link: `/demandes/${id}`,
        data: { service_request_id: id },
        dedupeKey: `service_request.cancelled:${id}`,
        email: true,
      });
    return this.get(access, id);
  }

  /**
   * Relancer une demande sans technicien (2026-12-10) : nouvelle recherche depuis la zone A, frais recalculés au
   * barème du moment, relance plus chère de nouveau possible. Le créateur est prévenu comme à l'envoi.
   */
  async relaunch(
    access: OrganizationAccess,
    id: string,
    userId: string,
  ): Promise<ServiceRequestDto> {
    const current = await this.find(id);
    const notRelaunchable = () =>
      conflict(
        'Seule une demande sans technicien peut être relancée',
        'request_not_relaunchable',
      );
    if (current.status !== 'NO_TECHNICIAN') throw notRelaunchable();
    const establishment = await this.activeEstablishment(
      current.establishmentId,
    );
    checkSchedule(current.urgency, current.scheduledFor, new Date());
    const fee = await this.pricing.quote(establishment, current.urgency);
    const previous = current.travelFeeCents;
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.serviceRequest.updateMany({
        where: { id, status: 'NO_TECHNICIAN' },
        data: {
          status: 'SUBMITTED',
          travelFeeCents: fee.travel_fee_cents,
          currency: fee.currency,
          pricingSnapshot: {
            ...fee,
            relaunch: { previous_fee_cents: previous, at: new Date() },
          } as Prisma.InputJsonValue,
          priceIncreaseStatus: null,
          priceIncreasePercent: null,
          priceIncreaseProposedAt: null,
          priceIncreaseRespondedAt: null,
          searchGeneration: { increment: 1 },
          searchStartZone: null,
        },
      });
      if (count !== 1) throw notRelaunchable();
      await this.addHistory(tx, current, 'NO_TECHNICIAN', 'SUBMITTED', userId);
    });
    await this.emit(this.dispatchListeners, id);
    return this.get(access, id);
  }

  /**
   * Supprimer une demande (2026-12-10) : brouillon ou sans technicien. Elle est annulée et masquée des listes ;
   * rien n'est effacé en base (historique conservé). L'équipement est libéré pour une nouvelle demande.
   */
  async remove(id: string, userId: string): Promise<void> {
    const current = await this.find(id);
    const notDeletable = () =>
      conflict(
        'Seul un brouillon ou une demande sans technicien peut être supprimé',
        'request_not_deletable',
      );
    const deletable: ServiceRequestStatus[] = ['DRAFT', 'NO_TECHNICIAN'];
    if (!deletable.includes(current.status)) throw notDeletable();
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.serviceRequest.updateMany({
        where: { id, status: { in: deletable } },
        data: {
          status: 'CANCELLED',
          cancelledAt: now,
          cancelledById: userId,
          cancelReason: 'Demande supprimée',
          deletedAt: now,
          deletedById: userId,
        },
      });
      if (count !== 1) throw notDeletable();
      await this.addHistory(
        tx,
        current,
        current.status,
        'CANCELLED',
        userId,
        'Demande supprimée',
      );
    });
    await this.emit(this.cancelListeners, id);
  }

  // ------------------------------------------------------------------ hausse de prix (F14)

  /** Le restaurateur accepte la relance plus chère : nouveaux frais, recherche relancée en zone A. */
  async acceptPriceIncrease(
    access: OrganizationAccess,
    id: string,
    userId: string,
  ): Promise<ServiceRequestDto> {
    const current = await this.find(id);
    if (
      current.priceIncreaseStatus !== 'PROPOSED' ||
      current.priceIncreasePercent === null ||
      current.travelFeeCents === null ||
      !['SUBMITTED', 'NO_TECHNICIAN'].includes(current.status)
    )
      throw NO_PRICE_INCREASE();
    const percent = current.priceIncreasePercent;
    const fee = increasedFee(current.travelFeeCents, percent);
    const snapshot = {
      ...((current.pricingSnapshot ?? {}) as Record<string, unknown>),
      price_increase: {
        percent,
        previous_fee_cents: current.travelFeeCents,
        travel_fee_cents: fee,
      },
      travel_fee_cents: fee,
    };
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.serviceRequest.updateMany({
        where: {
          id,
          priceIncreaseStatus: 'PROPOSED',
          status: { in: ['SUBMITTED', 'NO_TECHNICIAN'] },
        },
        data: {
          status: 'SUBMITTED',
          priceIncreaseStatus: 'ACCEPTED',
          priceIncreaseRespondedAt: new Date(),
          travelFeeCents: fee,
          pricingSnapshot: snapshot as Prisma.InputJsonValue,
          // Nouvelle recherche au nouveau prix, depuis la zone A
          searchGeneration: { increment: 1 },
          searchStartZone: null,
        },
      });
      if (count !== 1) throw NO_PRICE_INCREASE();
      if (current.status === 'NO_TECHNICIAN')
        await this.addHistory(
          tx,
          current,
          'NO_TECHNICIAN',
          'SUBMITTED',
          userId,
        );
    });
    await this.emit(this.dispatchListeners, id);
    return this.get(access, id);
  }

  /** Le restaurateur refuse la relance plus chère : la recherche en cours continue jusqu'à son terme. */
  async declinePriceIncrease(
    access: OrganizationAccess,
    id: string,
  ): Promise<ServiceRequestDto> {
    const { count } = await this.prisma.client.serviceRequest.updateMany({
      where: { id, priceIncreaseStatus: 'PROPOSED' },
      data: {
        priceIncreaseStatus: 'DECLINED',
        priceIncreaseRespondedAt: new Date(),
      },
    });
    if (count !== 1) throw NO_PRICE_INCREASE();
    return this.get(access, id);
  }

  // ------------------------------------------------------------------ diffusion (F14)

  private readonly dispatchListeners: RequestListener[] = [];
  private readonly cancelListeners: RequestListener[] = [];

  /** Appelé après l'envoi et après une relance plus chère acceptée (module dispatch). */
  onDispatchNeeded(listener: RequestListener): void {
    this.dispatchListeners.push(listener);
  }

  /** Appelé après une annulation (module dispatch : retrait des propositions). */
  onCancelled(listener: RequestListener): void {
    this.cancelListeners.push(listener);
  }

  /** Transitions écrites pour la diffusion, dans sa transaction (contexte « dispatch », ADR 0011). */
  async markAssigned(
    tx: Tx,
    request: { id: string; organizationId: string },
    technicianUserId: string,
  ): Promise<boolean> {
    const { count } = await tx.serviceRequest.updateMany({
      where: { id: request.id, status: 'SUBMITTED' },
      data: { status: 'ASSIGNED' },
    });
    if (count !== 1) return false;
    await this.addHistory(
      tx,
      request,
      'SUBMITTED',
      'ASSIGNED',
      technicianUserId,
    );
    return true;
  }

  /**
   * Désistement du technicien (R24) : la demande redevient « envoyée » et une nouvelle recherche part aussitôt sur
   * toutes les zones (zone C), aux mêmes frais. Contexte « dispatch », dans la transaction de l'appelant.
   */
  async markRelaunchedAfterWithdrawal(
    tx: Tx,
    request: { id: string; organizationId: string },
    actorUserId: string | null,
    reason: string,
  ): Promise<boolean> {
    const { count } = await tx.serviceRequest.updateMany({
      where: { id: request.id, status: 'ASSIGNED' },
      data: {
        status: 'SUBMITTED',
        searchGeneration: { increment: 1 },
        searchStartZone: 'C',
      },
    });
    if (count !== 1) return false;
    await this.addHistory(
      tx,
      request,
      'ASSIGNED',
      'SUBMITTED',
      actorUserId,
      reason,
    );
    return true;
  }

  /** Arrivée du technicien acquise (R05) : la demande est en cours (auteur : le technicien). */
  async markInProgress(
    tx: Tx,
    request: { id: string; organizationId: string },
    technicianUserId: string,
  ): Promise<boolean> {
    const { count } = await tx.serviceRequest.updateMany({
      where: { id: request.id, status: 'ASSIGNED' },
      data: { status: 'IN_PROGRESS' },
    });
    if (count !== 1) return false;
    await this.addHistory(
      tx,
      request,
      'ASSIGNED',
      'IN_PROGRESS',
      technicianUserId,
    );
    return true;
  }

  /**
   * Clôture de la demande (F16) : intervention terminée, rapport seul, devis refusé ou expiré (R22, auteur vide :
   * passage périodique). Dans la transaction de l'appelant, contexte système « interventions ».
   */
  async markCompleted(
    tx: Tx,
    request: { id: string; organizationId: string },
    actorUserId: string | null,
  ): Promise<boolean> {
    const { count } = await tx.serviceRequest.updateMany({
      where: { id: request.id, status: 'IN_PROGRESS' },
      data: { status: 'COMPLETED' },
    });
    if (count !== 1) return false;
    await this.addHistory(tx, request, 'IN_PROGRESS', 'COMPLETED', actorUserId);
    return true;
  }

  async markNoTechnician(
    tx: Tx,
    request: { id: string; organizationId: string },
  ): Promise<boolean> {
    const { count } = await tx.serviceRequest.updateMany({
      where: { id: request.id, status: 'SUBMITTED' },
      data: { status: 'NO_TECHNICIAN' },
    });
    if (count !== 1) return false;
    await this.addHistory(tx, request, 'SUBMITTED', 'NO_TECHNICIAN', null);
    return true;
  }

  /** Propose une seule fois la relance plus chère (demande urgente sans technicien). */
  async proposePriceIncrease(
    tx: Tx,
    id: string,
    percent: number,
  ): Promise<boolean> {
    const { count } = await tx.serviceRequest.updateMany({
      where: { id, status: 'SUBMITTED', priceIncreaseStatus: null },
      data: {
        priceIncreaseStatus: 'PROPOSED',
        priceIncreasePercent: percent,
        priceIncreaseProposedAt: new Date(),
      },
    });
    return count === 1;
  }

  // ------------------------------------------------------------------ technicien affecté (F14, F15)

  /**
   * Demandes lues par le technicien affecté, sous sa propre identité : la RLS ne lui montre que les demandes dont
   * son organisation a l'affectation active (et leurs pièces jointes non retirées).
   */
  async findAssigned(ids: string[]): Promise<AssignedRequestRow[]> {
    if (!ids.length) return [];
    return this.prisma.client.serviceRequest.findMany({
      where: { id: { in: ids } },
      select: ASSIGNED_SELECT,
    });
  }

  // ------------------------------------------------------------------ interne

  private async emit(listeners: RequestListener[], id: string): Promise<void> {
    for (const listener of listeners) {
      try {
        await listener(id);
      } catch (error) {
        // La tâche périodique de la diffusion reprendra la demande
        this.logger.error(
          `Diffusion de la demande ${id} reportée : ${(error as Error).message}`,
        );
      }
    }
  }

  /** Position géocodée de l'établissement (null si le géocodage a échoué). */
  private async coordinates(
    establishmentId: string,
  ): Promise<{ latitude: number | null; longitude: number | null }> {
    const rows = await this.prisma.client.$queryRaw<
      { latitude: number | null; longitude: number | null }[]
    >`
      SELECT app.ST_Y(location::app.geometry) AS latitude, app.ST_X(location::app.geometry) AS longitude
      FROM app.establishments WHERE id = ${establishmentId}::uuid`;
    return rows[0] ?? { latitude: null, longitude: null };
  }

  /** Demande lue (la RLS et la garde ont déjà vérifié le périmètre) ; 404 sinon. */
  private async find(id: string): Promise<DetailRow> {
    const request = await this.prisma.client.serviceRequest.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });
    // Demande supprimée : introuvable pour le restaurateur (anciennes notifications comprises)
    if (!request || request.deletedAt) throw OUT_OF_SCOPE('service_request');
    return request;
  }

  private actionsFor(
    access: OrganizationAccess,
    status: string,
    priceIncreaseStatus: string | null = null,
    late = false,
  ): string[] {
    return allowedActions(
      status,
      priceIncreaseStatus,
      access.permissions,
      access.organization.status === 'SUSPENDED',
      late,
    );
  }

  /** Une seule demande ouverte (ni annulée ni clôturée) par équipement. */
  private async ensureNoOpenRequest(equipmentId: string): Promise<void> {
    const open = await this.prisma.client.serviceRequest.findFirst({
      where: { equipmentId, status: { notIn: ['CANCELLED', 'COMPLETED'] } },
      select: { id: true },
    });
    if (open) throw OPEN_REQUEST_EXISTS();
  }

  /** Établissement de la demande, non archivé. */
  private async activeEstablishment(id: string) {
    const establishment = await this.prisma.client.establishment.findUnique({
      where: { id },
      select: {
        id: true,
        name: true,
        addressLine1: true,
        addressLine2: true,
        postalCode: true,
        city: true,
        countryCode: true,
        contactName: true,
        contactPhone: true,
        accessInstructions: true,
        accessPhotoFileId: true,
        kind: true,
        archivedAt: true,
      },
    });
    if (!establishment) throw OUT_OF_SCOPE('establishment');
    if (establishment.archivedAt)
      throw conflict(
        'Cet établissement est archivé : aucune demande ne peut y être faite',
        'establishment_archived',
      );
    return establishment;
  }

  /**
   * Équipement utilisable pour une demande : visible (même organisation, RLS), rangé dans l'établissement de la
   * demande et non archivé.
   */
  private async usableEquipment(
    equipmentId: string,
    establishmentId: string,
  ): Promise<void> {
    const equipment = await this.prisma.client.equipment.findUnique({
      where: { id: equipmentId },
      select: {
        archivedAt: true,
        library: { select: { establishmentId: true } },
      },
    });
    if (!equipment) throw OUT_OF_SCOPE('equipment');
    if (equipment.library.establishmentId !== establishmentId)
      throw invalid(
        'Cet équipement n’est pas rangé dans l’établissement de la demande',
        'equipment_not_in_establishment',
      );
    if (equipment.archivedAt)
      throw conflict(
        'Cet équipement est archivé : le restaurer avant de faire une demande',
        'equipment_archived',
      );
  }

  /** Fiche de l'équipement au moment de l'envoi, sans ce qui ne décrit pas la machine. */
  private equipmentSnapshot(
    row: Awaited<ReturnType<EquipmentService['find']>>,
  ): Record<string, unknown> {
    const {
      allowed_actions: _actions,
      version: _version,
      archived_at: _archived,
      created_at: _created,
      updated_at: _updated,
      ...snapshot
    } = toEquipmentDto(row, false);
    return snapshot;
  }

  private async addHistory(
    tx: Tx,
    request: { id: string; organizationId: string },
    fromStatus: ServiceRequestStatus | null,
    toStatus: ServiceRequestStatus,
    userId: string | null,
    reason: string | null = null,
  ): Promise<void> {
    await tx.serviceRequestStatusHistory.create({
      data: {
        organizationId: request.organizationId,
        serviceRequestId: request.id,
        fromStatus,
        toStatus,
        actorUserId: userId,
        reason,
      },
    });
  }

  /** Notification (et e-mail) au créateur, après la transaction : un échec n'annule pas l'opération. */
  private async notifyCreator(
    request: DetailRow,
    input: NotificationInput,
  ): Promise<void> {
    try {
      await this.notifications.notify(
        {
          id: request.createdBy.id,
          email: request.createdBy.email,
          firstName: request.createdBy.firstName,
        },
        input,
      );
    } catch (error) {
      this.logger.error(
        `Notification ${input.type} non créée : ${(error as Error).message}`,
      );
    }
  }
}
