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
import {
  allowedActions,
  DETAIL_INCLUDE,
  equipmentDisplayName,
  SUMMARY_INCLUDE,
  toAttachmentDto,
  toDetailDto,
  toHistoryDto,
  toSummaryDto,
  type DetailRow,
} from './service-request.mapper.js';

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
const CANCELLABLE: ServiceRequestStatus[] = ['DRAFT', 'SUBMITTED'];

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
      status: query.status,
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
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.serviceRequest.count({ where }),
    ]);
    return {
      items: items.map((item) =>
        toSummaryDto(item, this.actionsFor(access, item.status)),
      ),
      total,
    };
  }

  async get(
    access: OrganizationAccess,
    id: string,
  ): Promise<ServiceRequestDto> {
    const request = await this.find(id);
    return toDetailDto(request, this.actionsFor(access, request.status));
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
    const attachment = await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        request.organizationId,
        userId,
        upload,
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
  ): Promise<RequestDownloadLinkDto> {
    const attachment =
      await this.prisma.client.serviceRequestAttachment.findFirst({
        where: { id: attachmentId, serviceRequestId: id, archivedAt: null },
        select: { fileId: true },
      });
    if (!attachment) throw ATTACHMENT_NOT_FOUND();
    const link = await this.files.signedUrl(attachment.fileId);
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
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
    return this.get(access, id);
  }

  /** Annulation, gratuite tant qu'aucun technicien n'est engagé (brouillon ou envoyée, F13 A). */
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
    if (!CANCELLABLE.includes(current.status)) throw notCancellable();
    const reason = input.reason ?? null;

    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.serviceRequest.updateMany({
        where: { id, status: { in: CANCELLABLE } },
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

  // ------------------------------------------------------------------ interne

  /** Demande lue (la RLS et la garde ont déjà vérifié le périmètre) ; 404 sinon. */
  private async find(id: string): Promise<DetailRow> {
    const request = await this.prisma.client.serviceRequest.findUnique({
      where: { id },
      include: DETAIL_INCLUDE,
    });
    if (!request) throw OUT_OF_SCOPE('service_request');
    return request;
  }

  private actionsFor(access: OrganizationAccess, status: string): string[] {
    return allowedActions(
      status,
      access.permissions,
      access.organization.status === 'SUSPENDED',
    );
  }

  /** Une seule demande en cours (non annulée) par équipement. */
  private async ensureNoOpenRequest(equipmentId: string): Promise<void> {
    const open = await this.prisma.client.serviceRequest.findFirst({
      where: { equipmentId, status: { not: 'CANCELLED' } },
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
    userId: string,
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
