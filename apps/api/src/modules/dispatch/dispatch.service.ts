import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { asDispatchSystem } from '../../core/database/request-context.js';
import { ClientTechniciansService } from '../client-technicians/client-technicians.service.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ChangePublisher } from '../../core/events/change-publisher.js';
import type { Tx } from '../../core/database/transaction.js';
import type {
  DispatchRound,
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
  technicianFee,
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
  searchGeneration: true,
  searchStartZone: true,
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
  searchGeneration: number;
  /** Première zone de la recherche en cours (null : A) ; C après un désistement (R24) */
  searchStartZone: DispatchZone | null;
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
 * Diffusion des demandes envoyées (F14, refondue le 2026-12-10).
 * - Tous les techniciens compatibles (compétence, zone couverte, hors absence) reçoivent la proposition dès l'envoi,
 *   et ceux qui le deviennent ensuite à chaque passage : ils la voient dans leur liste et peuvent l'accepter.
 * - Les vagues (A, puis B, puis C, au moins 10 min chacune, même vides) décident qui est notifié : les techniciens
 *   en ligne de la zone atteinte. Un technicien qui passe en ligne est notifié aussitôt des demandes de sa zone.
 * - Après la vague C sans preneur : « aucun technicien » ; le restaurateur peut relancer (nouvelle recherche).
 * Fonctionne dans le contexte système « dispatch » (ADR 0011). Idempotent : appelé à l'envoi, après une relance,
 * au passage en ligne d'un technicien et chaque minute par le worker (sweep) ; une demande est verrouillée
 * pendant son avancement. Seul module qui écrit dans dispatch_rounds, technician_offers et assignments.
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
    private readonly favorites: ClientTechniciansService,
    private readonly changes: ChangePublisher,
  ) {}

  onModuleInit(): void {
    this.requests.onDispatchNeeded((id) => this.advance(id));
    this.requests.onCancelled((id) => this.stop(id));
    this.coverage.onWentOnline((profileId) => this.technicianOnline(profileId));
  }

  /** Tâche périodique : toutes les demandes en recherche (nouveaux candidats, notifications, fin de vague). */
  async sweep(now: Date = new Date()): Promise<number> {
    let cursor: string | undefined;
    let count = 0;
    for (;;) {
      const batch = await asDispatchSystem(
        async () =>
          await this.prisma.client.serviceRequest.findMany({
            where: { status: 'SUBMITTED' },
            select: { id: true },
            orderBy: { id: 'asc' },
            take: 200,
            ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
          }),
      );
      for (const { id } of batch) {
        try {
          await this.advance(id, now);
        } catch (error) {
          this.logger.error(
            `Diffusion de ${id} en échec : ${(error as Error).message}`,
          );
        }
      }
      count += batch.length;
      if (batch.length < 200) return count;
      cursor = batch.at(-1)!.id;
    }
  }

  /** Fait avancer la recherche d'une demande : vague en cours, nouveaux candidats, notifications, fin. */
  async advance(id: string, now: Date = new Date()): Promise<void> {
    const notices: Notice[] = [];
    const changed = await asDispatchSystem(async () => {
      const settings = await this.settings.current();
      return await this.prisma.client.$transaction(
        async (tx) => await this.step(tx, id, settings, now, notices),
      );
    });
    if (changed) await this.changes.requestChanged(id);
    await this.send(notices);
  }

  /** Un technicien passe en ligne : il est notifié tout de suite des demandes en cours qui ont atteint sa zone. */
  async technicianOnline(technicianProfileId: string): Promise<void> {
    const requests = await asDispatchSystem(
      async () =>
        await this.prisma.client.technicianOffer.findMany({
          where: {
            technicianProfileId,
            status: 'PENDING',
            notified: false,
            serviceRequest: { status: 'SUBMITTED' },
          },
          select: { serviceRequestId: true },
          distinct: ['serviceRequestId'],
        }),
    );
    for (const { serviceRequestId } of requests)
      await this.advance(serviceRequestId);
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

  /** Renvoie vrai si la recherche a avancé (vague, technicien notifié, fin) : écrans à prévenir. */
  private async step(
    tx: Tx,
    id: string,
    settings: DispatchSetting,
    now: Date,
    notices: Notice[],
  ): Promise<boolean> {
    // Verrou de la demande : un seul avancement à la fois (worker, envoi, relance, passage en ligne)
    await tx.$queryRaw`SELECT id FROM app.service_requests WHERE id = ${id}::uuid FOR UPDATE`;
    const request = (await tx.serviceRequest.findUnique({
      where: { id },
      select: REQUEST_SELECT,
    })) as DispatchRequest | null;
    if (!request || request.status !== 'SUBMITTED') return false;

    const rounds = await tx.dispatchRound.findMany({
      where: { serviceRequestId: id },
      orderBy: { number: 'asc' },
    });
    const generation = request.searchGeneration;
    const open = rounds.find((round) => round.closedAt === null);
    const last = rounds.at(-1);
    const number = (last?.number ?? 0) + 1;

    if (last && last.generation !== generation) {
      // Nouvelle recherche (relance, ou hausse acceptée) : on repart de la zone A, anciennes propositions retirées.
      // Après un désistement (R24) : toutes les zones tout de suite (zone C).
      await this.closeOpenRound(tx, id, 'SUPERSEDED', now);
      await tx.technicianOffer.updateMany({
        where: { serviceRequestId: id, status: 'PENDING' },
        data: { status: 'WITHDRAWN' },
      });
      const round = await this.openRound(
        tx,
        request,
        settings,
        request.searchStartZone ?? 'A',
        number,
        now,
        notices,
      );
      await this.refresh(tx, request, round, settings, now, notices);
      return true;
    }

    if (open && open.endsAt > now) {
      await this.refresh(tx, request, open, settings, now, notices);
      return notices.length > 0;
    }
    let zone: DispatchZone | null = 'A';
    if (open) {
      await this.closeOpenRound(tx, id, 'EXPIRED', now);
      zone = nextZone(open.zone);
    } else if (last) zone = nextZone(last.zone);

    if (!zone) {
      await this.finish(tx, request, notices);
      return true;
    }
    const round = await this.openRound(
      tx,
      request,
      settings,
      zone,
      number,
      now,
      notices,
    );
    await this.refresh(tx, request, round, settings, now, notices);
    return true;
  }

  /** Nouvelle vague : au moins 10 min, même sans technicien ; relance plus chère proposée en vague C (urgence). */
  private async openRound(
    tx: Tx,
    request: DispatchRequest,
    settings: DispatchSetting,
    zone: DispatchZone,
    number: number,
    now: Date,
    notices: Notice[],
  ): Promise<DispatchRound> {
    const increased = request.priceIncreaseStatus === 'ACCEPTED';
    const fee = request.travelFeeCents ?? 0;
    const round = await tx.dispatchRound.create({
      data: {
        organizationId: request.organizationId,
        serviceRequestId: request.id,
        number,
        zone,
        priceIncreased: increased,
        generation: request.searchGeneration,
        travelFeeCents: fee,
        technicianFeeCents: technicianFee(
          fee,
          settings.travelFeeCommissionPercent,
        ),
        startedAt: now,
        endsAt: waveEnd(now, request.urgency, request.scheduledFor, settings),
      },
    });

    // Recherche relancée après un désistement (R24) : sans coût supplémentaire, aucune hausse proposée
    if (
      request.searchStartZone === null &&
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
      const equipment = equipmentOf(request.equipmentSnapshot);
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
    return round;
  }

  /**
   * Propositions et notifications de la vague en cours :
   * - tout nouveau technicien compatible reçoit la proposition (visible dans sa liste, sans notification) ;
   * - les propositions en attente de la zone atteinte sont notifiées aux techniciens en ligne, une seule fois.
   */
  private async refresh(
    tx: Tx,
    request: DispatchRequest,
    round: DispatchRound,
    settings: DispatchSetting,
    now: Date,
    notices: Notice[],
  ): Promise<void> {
    const equipment = equipmentOf(request.equipmentSnapshot);
    const place = placeOf(request.establishmentSnapshot);
    const scheduled = request.urgency === 'SCHEDULED';
    const candidates = await this.coverage.findCandidates({
      location: place.location,
      departmentCode: departmentFromPostalCode(place.postalCode),
      equipmentTypeId: equipment.equipmentTypeId,
      categoryId: equipment.equipmentTypeId ? null : equipment.categoryId,
      // Planifiée : horaires et absences au créneau ; sinon absences maintenant (horaires : notification seulement)
      at: scheduled ? request.scheduledFor : now,
      checkHours: scheduled,
    });
    // Une proposition par technicien et par recherche (déclinée : pas de nouvelle proposition)
    const known = new Set(
      (
        await tx.technicianOffer.findMany({
          where: {
            serviceRequestId: request.id,
            dispatchRound: { generation: request.searchGeneration },
          },
          select: { technicianProfileId: true },
        })
      ).map((offer) => offer.technicianProfileId),
    );
    // R24 : un technicien qui s'est désisté de cette demande ne la reçoit plus
    for (const ended of await tx.assignment.findMany({
      where: {
        serviceRequestId: request.id,
        status: 'ENDED',
        endReason: { in: ['WITHDRAWN', 'NO_SHOW'] },
      },
      select: { technicianProfileId: true },
    }))
      known.add(ended.technicianProfileId);
    const fresh = candidates.filter(
      (candidate) => !known.has(candidate.technicianProfileId),
    );
    const fee = round.travelFeeCents;
    const payout = round.technicianFeeCents ?? fee;
    if (fresh.length) {
      await tx.technicianOffer.createMany({
        data: fresh.map((candidate) => ({
          organizationId: request.organizationId,
          serviceRequestId: request.id,
          dispatchRoundId: round.id,
          technicianProfileId: candidate.technicianProfileId,
          technicianOrganizationId: candidate.organizationId,
          distanceM:
            candidate.distanceKm === null
              ? null
              : Math.round(candidate.distanceKm * 1000),
          zone: zoneForDistance(candidate.distanceKm, settings),
          travelFeeCents: fee,
          technicianFeeCents: payout,
        })),
      });
      await tx.dispatchRound.update({
        where: { id: round.id },
        data: { offerCount: { increment: fresh.length } },
      });
    }

    const waiting = await tx.technicianOffer.findMany({
      where: {
        serviceRequestId: request.id,
        status: 'PENDING',
        notified: false,
        dispatchRound: { generation: request.searchGeneration },
      },
      select: {
        id: true,
        zone: true,
        technicianFeeCents: true,
        travelFeeCents: true,
        technicianProfile: {
          select: {
            id: true,
            user: { select: { id: true, email: true, firstName: true } },
          },
        },
      },
    });
    // Favoris de l'organisation cliente : prévenus dès la première vague s'ils sont compatibles et en ligne
    const favorites = await this.favorites.favoriteIds(
      tx,
      request.organizationId,
    );
    const reached = waiting.filter((offer) =>
      shouldNotify(
        true,
        offer.zone,
        round.zone,
        favorites.has(offer.technicianProfile.id),
      ),
    );
    if (!reached.length) return;
    const presence = await this.coverage.presence(
      reached.map((offer) => offer.technicianProfile.id),
      now,
    );
    for (const offer of reached) {
      const online = presence.get(offer.technicianProfile.id)?.online ?? false;
      if (
        !shouldNotify(
          online,
          offer.zone,
          round.zone,
          favorites.has(offer.technicianProfile.id),
        )
      )
        continue;
      await tx.technicianOffer.update({
        where: { id: offer.id },
        data: { notified: true, notifiedAt: now },
      });
      notices.push({
        recipient: offer.technicianProfile.user,
        input: {
          type: 'offer.received',
          title:
            request.urgency === 'URGENT'
              ? 'Demande urgente près de chez vous'
              : 'Nouvelle demande d’intervention',
          body: `${equipment.displayName} à ${place.city} (${place.postalCode}), demande ${URGENCY_LABEL[request.urgency]}. Vous percevez ${formatEuros(offer.technicianFeeCents ?? offer.travelFeeCents)} pour le déplacement.`,
          link: `/technicien/propositions/${offer.id}`,
          data: { offer_id: offer.id, urgency: request.urgency },
          dedupeKey: `offer.received:${offer.id}`,
          email: request.urgency === 'URGENT',
        },
      });
    }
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
        ? ' Vous pouvez la relancer, au même tarif ou plus cher, ou la supprimer.'
        : ' Vous pouvez la relancer ou la supprimer.';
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
    // R02 (2026-12-10) : l'administration est prévenue (droit admin:dispatch.manage), sans e-mail
    const admins = await tx.user.findMany({
      where: {
        roles: {
          some: {
            revokedAt: null,
            // SUPER_ADMIN possède implicitement toutes les permissions
            role: {
              OR: [
                { code: 'SUPER_ADMIN' },
                {
                  permissions: {
                    some: {
                      revokedAt: null,
                      permission: { code: 'admin:dispatch.manage' },
                    },
                  },
                },
              ],
            },
          },
        },
      },
      select: { id: true, email: true, firstName: true },
    });
    for (const admin of admins)
      notices.push({
        recipient: admin,
        input: {
          type: 'admin.service_request_no_technician',
          title: 'Demande sans technicien',
          body: `Aucun technicien n’a accepté la demande « ${equipment.displayName} » (${URGENCY_LABEL[request.urgency]}).`,
          link: null,
          data: { service_request_id: request.id },
          dedupeKey: `admin.no_technician:${request.id}:${admin.id}:${Date.now()}`,
          email: false,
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
