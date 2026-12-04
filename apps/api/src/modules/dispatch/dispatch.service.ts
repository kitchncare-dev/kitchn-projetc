import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { asDispatchSystem } from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import type {
  DispatchRoundOutcome,
  DispatchSetting,
  DispatchZone,
  ServiceRequestUrgency,
} from '../../generated/prisma/client.js';
import {
  NotificationsService,
  type NotificationInput,
  type NotificationRecipient,
} from '../notifications/notifications.service.js';
import { increasedFee } from '../requests/service-request.mapper.js';
import { ServiceRequestsService } from '../requests/service-requests.service.js';
import { departmentFromPostalCode } from '../technicians/departments.js';
import { TechnicianCoverageService } from '../technicians/technician-coverage.service.js';
import {
  nextZone,
  shouldNotify,
  shouldProposeIncrease,
  waveEnd,
  zoneForDistance,
} from './dispatch-plan.js';
import { DispatchSettingsService } from './dispatch-settings.service.js';

/** Champs d'une demande lus par la diffusion. */
const REQUEST_SELECT = {
  id: true,
  organizationId: true,
  status: true,
  urgency: true,
  scheduledFor: true,
  travelFeeCents: true,
  currency: true,
  priceIncreaseStatus: true,
  equipmentSnapshot: true,
  establishmentSnapshot: true,
  createdBy: { select: { id: true, email: true, firstName: true } },
} as const;

type DispatchRequest = {
  id: string;
  organizationId: string;
  status: string;
  urgency: ServiceRequestUrgency;
  scheduledFor: Date | null;
  travelFeeCents: number | null;
  currency: string | null;
  priceIncreaseStatus: string | null;
  equipmentSnapshot: unknown;
  establishmentSnapshot: unknown;
  createdBy: NotificationRecipient;
};

type Notice = { recipient: NotificationRecipient; input: NotificationInput };

/** Montant lisible : 4200 → « 42,00 € ». */
export const formatEuros = (cents: number) =>
  `${(cents / 100).toFixed(2).replace('.', ',')} €`;

const URGENCY_LABEL: Record<ServiceRequestUrgency, string> = {
  URGENT: 'urgente',
  NORMAL: 'normale',
  SCHEDULED: 'planifiée',
};

/** Ce que la diffusion lit des copies figées à l'envoi. */
export function equipmentOf(snapshot: unknown) {
  const s = (snapshot ?? {}) as {
    display_name?: string;
    equipment_type?: { id: string; category_id: string } | null;
  };
  return {
    displayName: s.display_name ?? 'Équipement',
    equipmentTypeId: s.equipment_type?.id ?? null,
    categoryId: s.equipment_type?.category_id ?? null,
  };
}

export function placeOf(snapshot: unknown) {
  const s = (snapshot ?? {}) as {
    city?: string;
    postal_code?: string;
    latitude?: number | null;
    longitude?: number | null;
  };
  return {
    city: s.city ?? '',
    postalCode: s.postal_code ?? '',
    location:
      typeof s.latitude === 'number' && typeof s.longitude === 'number'
        ? { latitude: s.latitude, longitude: s.longitude }
        : null,
  };
}

/**
 * Diffusion des demandes envoyées (F14) : vagues successives par zone de distance (A, B, C), propositions aux
 * techniciens compatibles, relance plus chère proposée pour une urgence sans technicien, fin de recherche.
 * Fonctionne dans le contexte système « dispatch » (ADR 0011). Idempotent : appelé à l'envoi, après une relance
 * acceptée, et chaque minute par le worker (sweep) ; une demande est verrouillée pendant son avancement.
 * Seul module qui écrit dans dispatch_rounds, technician_offers et assignments.
 */
@Injectable()
export class DispatchService implements OnModuleInit {
  private readonly logger = new Logger(DispatchService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requests: ServiceRequestsService,
    private readonly coverage: TechnicianCoverageService,
    private readonly settings: DispatchSettingsService,
    private readonly notifications: NotificationsService,
  ) {}

  onModuleInit(): void {
    this.requests.onDispatchNeeded((id) => this.advance(id));
    this.requests.onCancelled((id) => this.stop(id));
  }

  /** Tâche périodique : demandes sans vague ouverte, ou dont la vague est terminée. */
  async sweep(now: Date = new Date()): Promise<number> {
    const due = await asDispatchSystem(
      async () =>
        await this.prisma.client.serviceRequest.findMany({
          where: {
            status: 'SUBMITTED',
            OR: [
              { dispatchRounds: { none: { closedAt: null } } },
              {
                dispatchRounds: {
                  some: { closedAt: null, endsAt: { lte: now } },
                },
              },
            ],
          },
          select: { id: true },
          orderBy: { submittedAt: 'asc' },
          take: 200,
        }),
    );
    for (const { id } of due) {
      try {
        await this.advance(id, now);
      } catch (error) {
        this.logger.error(
          `Diffusion de ${id} en échec : ${(error as Error).message}`,
        );
      }
    }
    return due.length;
  }

  /** Fait avancer la recherche d'une demande jusqu'à une vague qui attend des réponses (ou la fin). */
  async advance(id: string, now: Date = new Date()): Promise<void> {
    const notices: Notice[] = [];
    await asDispatchSystem(async () => {
      const settings = await this.settings.current();
      // Une vague sans technicien se termine aussitôt : au plus 6 vagues (A, B, C, puis A, B, C plus chères)
      for (let step = 0; step < 8; step++) {
        const waiting = await this.prisma.client.$transaction(
          async (tx) => await this.step(tx, id, settings, now, notices),
        );
        if (waiting) break;
      }
    });
    await this.send(notices);
  }

  /** Annulation de la demande : vague fermée, propositions retirées. */
  async stop(id: string): Promise<void> {
    await asDispatchSystem(
      async () =>
        await this.prisma.client.$transaction(async (tx) => {
          const now = new Date();
          await this.closeOpenRound(tx, id, 'CANCELLED', now);
          await tx.technicianOffer.updateMany({
            where: { serviceRequestId: id, status: 'PENDING' },
            data: { status: 'WITHDRAWN' },
          });
        }),
    );
  }

  // ------------------------------------------------------------------ interne

  /** Une étape ; true : on attend (vague ouverte avec des propositions, ou recherche terminée). */
  private async step(
    tx: Tx,
    id: string,
    settings: DispatchSetting,
    now: Date,
    notices: Notice[],
  ): Promise<boolean> {
    // Verrou de la demande : un seul avancement à la fois (worker, envoi, relance)
    await tx.$queryRaw`SELECT id FROM app.service_requests WHERE id = ${id}::uuid FOR UPDATE`;
    const request = (await tx.serviceRequest.findUnique({
      where: { id },
      select: REQUEST_SELECT,
    })) as DispatchRequest | null;
    if (!request || request.status !== 'SUBMITTED') return true;

    const rounds = await tx.dispatchRound.findMany({
      where: { serviceRequestId: id },
      orderBy: { number: 'asc' },
    });
    const open = rounds.find((round) => round.closedAt === null);
    const last = rounds.at(-1);
    const increased = request.priceIncreaseStatus === 'ACCEPTED';

    let zone: DispatchZone | null;
    if (increased && !rounds.some((round) => round.priceIncreased)) {
      // Relance plus chère acceptée : on repart de la zone A, les anciennes propositions sont retirées
      await this.closeOpenRound(tx, id, 'SUPERSEDED', now);
      await tx.technicianOffer.updateMany({
        where: { serviceRequestId: id, status: 'PENDING' },
        data: { status: 'WITHDRAWN' },
      });
      zone = 'A';
    } else if (open) {
      if (open.endsAt > now) return true;
      await this.closeOpenRound(tx, id, 'EXPIRED', now);
      zone = nextZone(open.zone);
    } else {
      zone = last ? nextZone(last.zone) : 'A';
    }

    if (!zone) {
      await this.finish(tx, request, notices);
      return true;
    }
    return this.openRound(
      tx,
      request,
      settings,
      zone,
      increased,
      (last?.number ?? 0) + 1,
      now,
      notices,
    );
  }

  private async openRound(
    tx: Tx,
    request: DispatchRequest,
    settings: DispatchSetting,
    zone: DispatchZone,
    increased: boolean,
    number: number,
    now: Date,
    notices: Notice[],
  ): Promise<boolean> {
    const equipment = equipmentOf(request.equipmentSnapshot);
    const place = placeOf(request.establishmentSnapshot);
    const candidates = await this.coverage.findCandidates({
      location: place.location,
      departmentCode: departmentFromPostalCode(place.postalCode),
      equipmentTypeId: equipment.equipmentTypeId,
      categoryId: equipment.equipmentTypeId ? null : equipment.categoryId,
      at: request.urgency === 'SCHEDULED' ? request.scheduledFor : now,
    });
    // Vagues cumulatives : un technicien qui a déjà une proposition en attente n'en reçoit pas une seconde
    const holding = new Set(
      (
        await tx.technicianOffer.findMany({
          where: { serviceRequestId: request.id, status: 'PENDING' },
          select: { technicianProfileId: true },
        })
      ).map((offer) => offer.technicianProfileId),
    );
    const targets = candidates.filter(
      (candidate) =>
        zoneForDistance(candidate.distanceKm, settings) === zone &&
        !holding.has(candidate.technicianProfileId),
    );
    const fee = request.travelFeeCents ?? 0;
    const round = await tx.dispatchRound.create({
      data: {
        organizationId: request.organizationId,
        serviceRequestId: request.id,
        number,
        zone,
        priceIncreased: increased,
        travelFeeCents: fee,
        offerCount: targets.length,
        startedAt: now,
        // Sans technicien dans la zone, la vague se termine aussitôt
        endsAt: targets.length
          ? waveEnd(now, request.urgency, request.scheduledFor, settings)
          : now,
      },
    });

    if (
      shouldProposeIncrease(
        request.urgency,
        zone,
        increased,
        request.priceIncreaseStatus !== null,
      ) &&
      (await this.requests.proposePriceIncrease(
        tx,
        request.id,
        settings.priceIncreasePercent,
      ))
    ) {
      const newFee = increasedFee(fee, settings.priceIncreasePercent);
      notices.push({
        recipient: request.createdBy,
        input: {
          type: 'service_request.price_increase_proposed',
          title: 'Aucun technicien pour le moment',
          body: `Aucun technicien proche n’a encore accepté votre demande urgente pour « ${equipment.displayName} ». La recherche s’élargit ; vous pouvez aussi la relancer auprès des plus proches à ${formatEuros(newFee)} (+${settings.priceIncreasePercent} %).`,
          link: `/demandes/${request.id}`,
          data: {
            service_request_id: request.id,
            percent: settings.priceIncreasePercent,
            new_travel_fee_cents: newFee,
          },
          dedupeKey: `service_request.price_increase_proposed:${request.id}`,
          email: true,
        },
      });
    }

    if (!targets.length) return false;
    const profiles = await tx.technicianProfile.findMany({
      where: {
        id: { in: targets.map((target) => target.technicianProfileId) },
      },
      select: {
        id: true,
        isOnline: true,
        user: { select: { id: true, email: true, firstName: true } },
      },
    });
    const byId = new Map(profiles.map((profile) => [profile.id, profile]));
    for (const target of targets) {
      const profile = byId.get(target.technicianProfileId);
      if (!profile) continue;
      const notify = shouldNotify(
        profile.isOnline,
        request.urgency,
        zone,
        increased,
      );
      const offer = await tx.technicianOffer.create({
        data: {
          organizationId: request.organizationId,
          serviceRequestId: request.id,
          dispatchRoundId: round.id,
          technicianProfileId: target.technicianProfileId,
          technicianOrganizationId: target.organizationId,
          distanceM:
            target.distanceKm === null
              ? null
              : Math.round(target.distanceKm * 1000),
          travelFeeCents: fee,
          notified: notify,
        },
        select: { id: true },
      });
      if (notify)
        notices.push({
          recipient: profile.user,
          input: {
            type: 'offer.received',
            title:
              request.urgency === 'URGENT'
                ? 'Demande urgente près de chez vous'
                : 'Nouvelle demande d’intervention',
            body: `${equipment.displayName} à ${place.city} (${place.postalCode}), demande ${URGENCY_LABEL[request.urgency]}. Déplacement : ${formatEuros(fee)}.`,
            link: `/technicien/propositions/${offer.id}`,
            data: { offer_id: offer.id, urgency: request.urgency },
            dedupeKey: `offer.received:${offer.id}`,
            email: request.urgency === 'URGENT',
          },
        });
    }
    return true;
  }

  /** Fin de la recherche sans technicien : statut, propositions expirées, restaurateur prévenu. */
  private async finish(
    tx: Tx,
    request: DispatchRequest,
    notices: Notice[],
  ): Promise<void> {
    if (!(await this.requests.markNoTechnician(tx, request))) return;
    await tx.technicianOffer.updateMany({
      where: { serviceRequestId: request.id, status: 'PENDING' },
      data: { status: 'EXPIRED' },
    });
    const equipment = equipmentOf(request.equipmentSnapshot);
    const relaunch =
      request.priceIncreaseStatus === 'PROPOSED'
        ? ' Vous pouvez encore la relancer plus chère, ou l’annuler sans frais.'
        : ' Vous pouvez l’annuler sans frais.';
    notices.push({
      recipient: request.createdBy,
      input: {
        type: 'service_request.no_technician',
        title: 'Aucun technicien disponible',
        body: `Aucun technicien n’a accepté votre demande pour « ${equipment.displayName} ».${relaunch}`,
        link: `/demandes/${request.id}`,
        data: { service_request_id: request.id },
        dedupeKey: `service_request.no_technician:${request.id}:${Date.now()}`,
        email: true,
      },
    });
  }

  private async closeOpenRound(
    tx: Tx,
    serviceRequestId: string,
    outcome: DispatchRoundOutcome,
    now: Date,
  ): Promise<void> {
    await tx.dispatchRound.updateMany({
      where: { serviceRequestId, closedAt: null },
      data: { closedAt: now, outcome },
    });
  }

  /** Notifications après la transaction : un échec n'empêche pas la diffusion. */
  private async send(notices: Notice[]): Promise<void> {
    for (const notice of notices) {
      try {
        await this.notifications.notify(notice.recipient, notice.input);
      } catch (error) {
        this.logger.error(
          `Notification ${notice.input.type} non créée : ${(error as Error).message}`,
        );
      }
    }
  }
}
