import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  asInterventionsSystem,
  asQuotesSystem,
} from '../../core/database/request-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ChangePublisher } from '../../core/events/change-publisher.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Prisma, QuoteSetting } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { AssignmentsService } from '../dispatch/assignments.service.js';
import {
  NotificationsService,
  type NotificationInput,
  type NotificationRecipient,
} from '../notifications/notifications.service.js';
import {
  OUT_OF_SCOPE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import type {
  CreateDiagnosisDto,
  CreateQuoteDto,
  ProposeQuoteSlotsDto,
  QuoteSlotInputDto,
  DiagnosisDto,
  QuoteDto,
} from './dto/quote.dto.js';
import {
  customerActions,
  deadlineSteps,
  lineTotal,
  quoteTotals,
  slotsProblem,
  technicianActions,
  type DeadlineStep,
  type QuoteStatusValue,
} from './quote-rules.js';
import { StartCodesService } from '../dispatch/start-codes.service.js';
import { EquipmentHistoryService } from '../equipment/history.service.js';
import { parisDay } from '../interventions/intervention-rules.js';
import { QuoteSettingsService } from './quote-settings.service.js';

export const QUOTE_WRITE = 'quote.write';
export const QUOTE_APPROVE = 'quote.approve';

const QUOTE_INCLUDE = {
  technicianUser: {
    select: { id: true, email: true, firstName: true, lastName: true },
  },
  requestedBy: { select: { id: true, email: true, firstName: true } },
  chosenSlot: true,
  versions: {
    orderBy: { number: 'desc' },
    take: 1,
    include: {
      lines: { orderBy: { position: 'asc' } },
      slots: { orderBy: [{ startsAt: 'asc' }, { id: 'asc' }] },
    },
  },
  statusHistory: { orderBy: [{ occurredAt: 'asc' }, { id: 'asc' }] },
  // Code de démarrage de l'affectation : la RLS ne le montre qu'à l'organisation cliente ; jamais au technicien
  assignment: {
    select: { startCode: { select: { code: true, lockedAt: true } } },
  },
  intervention: { select: { status: true } },
} satisfies Prisma.QuoteInclude;
type QuoteRow = Prisma.QuoteGetPayload<{ include: typeof QUOTE_INCLUDE }>;

/** Champs d'un devis nécessaires à la clôture de sa demande (refus ou expiration). */
const CLOSED_QUOTE_SELECT = {
  id: true,
  assignmentId: true,
  serviceRequestId: true,
  organizationId: true,
  technicianUserId: true,
} as const;
type ClosedQuote = Prisma.QuoteGetPayload<{
  select: typeof CLOSED_QUOTE_SELECT;
}>;
type QuoteKey = {
  id: string;
  organizationId: string;
  technicianOrganizationId: string;
};

/** Qui lit le devis : le restaurateur (permissions dans son organisation) ou un technicien. */
type Viewer =
  | { kind: 'customer'; permissions: ReadonlySet<string>; suspended: boolean }
  | { kind: 'technician'; userId: string };

type Notice = { recipient: NotificationRecipient; input: NotificationInput };

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

const NOT_ALLOWED = (status: string) =>
  conflict(
    `Action impossible : le devis est au statut ${status}`,
    'quote_action_not_allowed',
  );
const DIAGNOSIS_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Aucun rapport de diagnostic',
    'diagnosis_not_found',
  );
const QUOTE_NOT_FOUND = () => OUT_OF_SCOPE('quote');

const isUniqueViolation = (error: unknown) =>
  (error as { code?: string } | null)?.code === 'P2002';

const euros = (cents: number) =>
  `${(cents / 100).toFixed(2).replace('.', ',')} €`;
const PARIS_TIME = new Intl.DateTimeFormat('fr-FR', {
  dateStyle: 'full',
  timeStyle: 'short',
  timeZone: 'Europe/Paris',
});
const when = (date: Date) => PARIS_TIME.format(date);

/**
 * Diagnostic et devis (F15, R05, R08). Le technicien affecté, arrivé sur place, rédige un rapport rapide puis peut
 * proposer un devis (lignes, créneaux) ; le restaurateur a `decision_minutes` pour choisir : intervention
 * immédiate (déplacement compris dans le total), à planifier (déplacement prélevé seul, `scheduling_hours` pour
 * choisir un créneau ou refuser) ou refus (déplacement prélevé). Délais appliqués à chaque lecture et action, et
 * chaque minute par le worker (contexte système « quotes », ADR 0012). Seul module qui écrit dans
 * diagnostic_reports, quotes, quote_versions, quote_lines, quote_slots et quote_status_history.
 * Les prélèvements eux-mêmes viendront avec F17 (prestataire de paiement à choisir, ADR à valider).
 */
@Injectable()
export class QuotesService {
  private readonly logger = new Logger(QuotesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly assignments: AssignmentsService,
    private readonly settings: QuoteSettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly startCodes: StartCodesService,
    private readonly history: EquipmentHistoryService,
    private readonly changes: ChangePublisher,
  ) {}

  // ------------------------------------------------------------------ rapport de diagnostic

  async diagnosisForAssignment(assignmentId: string): Promise<DiagnosisDto> {
    await this.assignments.find(assignmentId);
    const report = await this.prisma.client.diagnosticReport.findUnique({
      where: { assignmentId },
    });
    if (!report) throw DIAGNOSIS_NOT_FOUND();
    return toDiagnosisDto(report);
  }

  async diagnosisForRequest(serviceRequestId: string): Promise<DiagnosisDto> {
    const report = await this.prisma.client.diagnosticReport.findFirst({
      where: { serviceRequestId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    if (!report) throw DIAGNOSIS_NOT_FOUND();
    return toDiagnosisDto(report);
  }

  /** Rapport rapide (R05), une fois par affectation, après l'arrivée validée ; le restaurateur est prévenu. */
  async submitDiagnosis(
    assignmentId: string,
    userId: string,
    input: CreateDiagnosisDto,
  ): Promise<DiagnosisDto> {
    const { assignment, request } = await this.assignments.requireArrived(
      assignmentId,
      userId,
    );
    if (request.status !== 'IN_PROGRESS')
      throw conflict(
        'La demande n’est plus en cours',
        'request_not_in_progress',
      );
    const report = await this.prisma.client.diagnosticReport
      .create({
        data: {
          organizationId: assignment.organizationId,
          serviceRequestId: assignment.serviceRequestId,
          assignmentId,
          technicianOrganizationId: assignment.technicianOrganizationId,
          authorId: userId,
          causeIdentified: input.cause_identified,
          findings: input.findings.trim(),
        },
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error)
          ? conflict(
              'Le rapport de diagnostic est déjà envoyé',
              'diagnosis_already_submitted',
            )
          : error;
      });
    await this.send([
      {
        recipient: await this.user(request.createdById),
        input: {
          type: 'service_request.diagnosis_submitted',
          title: 'Diagnostic du technicien',
          body: input.cause_identified
            ? 'Le technicien a identifié la cause du problème. Consultez son rapport.'
            : 'Le technicien a transmis son rapport : la cause n’est pas encore identifiée.',
          link: `/demandes/${request.id}`,
          data: { service_request_id: request.id, diagnosis_id: report.id },
          dedupeKey: `service_request.diagnosis_submitted:${report.id}`,
        },
      },
    ]);
    return toDiagnosisDto(report);
  }

  // ------------------------------------------------------------------ devis : technicien

  async quoteForAssignment(
    assignmentId: string,
    userId: string,
  ): Promise<QuoteDto> {
    await this.assignments.find(assignmentId);
    const quote = await this.prisma.client.quote.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    if (!quote) throw QUOTE_NOT_FOUND();
    return this.read(quote.id, { kind: 'technician', userId });
  }

  /**
   * Devis (version 1) après le rapport : le restaurateur a `decision_minutes` pour choisir. Les créneaux servent
   * s'il choisit de planifier (ou faute de réponse).
   */
  async createQuote(
    assignmentId: string,
    userId: string,
    input: CreateQuoteDto,
    now = new Date(),
  ): Promise<QuoteDto> {
    const { assignment, request } = await this.assignments.requireArrived(
      assignmentId,
      userId,
    );
    if (request.status !== 'IN_PROGRESS')
      throw conflict(
        'La demande n’est plus en cours',
        'request_not_in_progress',
      );
    const report = await this.prisma.client.diagnosticReport.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    if (!report)
      throw conflict(
        'Le rapport de diagnostic doit être envoyé avant le devis',
        'diagnosis_required',
      );
    this.checkSlots(input, now);
    const settings = await this.settings.current();
    const decisionDeadline = new Date(
      now.getTime() + settings.decisionMinutes * 60_000,
    );
    const key = {
      organizationId: assignment.organizationId,
      technicianOrganizationId: assignment.technicianOrganizationId,
    };

    const quoteId = await this.prisma.client
      .$transaction(async (tx) => {
        const quote = await tx.quote.create({
          data: {
            ...key,
            serviceRequestId: assignment.serviceRequestId,
            assignmentId,
            technicianUserId: userId,
            requestedById: request.createdById,
            status: 'SUBMITTED',
            currentVersion: 1,
            decisionDeadline,
          },
        });
        await this.createVersion(
          tx,
          { ...key, id: quote.id },
          1,
          input,
          request.travelFeeCents ?? 0,
          request.currency ?? 'EUR',
          userId,
        );
        await this.addHistory(
          tx,
          { ...key, id: quote.id },
          null,
          'SUBMITTED',
          userId,
        );
        return quote.id;
      })
      .catch((error: unknown) => {
        throw isUniqueViolation(error)
          ? conflict(
              'Un devis existe déjà pour cette intervention',
              'quote_already_exists',
            )
          : error;
      });

    const totals = quoteTotals(input.lines);
    const fee = request.travelFeeCents ?? 0;
    const options = input.immediate_available
      ? `intervention immédiate (${euros(totals.total_cents + fee)} déplacement compris), à planifier, ou refus`
      : 'à planifier, ou refus';
    await this.send([
      {
        recipient: await this.user(request.createdById),
        input: {
          type: 'quote.submitted',
          title: 'Devis à valider',
          body: `Le technicien propose une réparation de ${euros(totals.total_cents)} TTC. Vous avez jusqu’à ${when(decisionDeadline)} pour choisir : ${options}. Sans réponse, le devis passera « à planifier ».`,
          link: `/demandes/${request.id}`,
          data: { service_request_id: request.id, quote_id: quoteId },
          dedupeKey: `quote.submitted:${quoteId}`,
          email: true,
        },
      },
    ]);
    return this.read(quoteId, { kind: 'technician', userId });
  }

  /**
   * Nouvelle version d'un devis rouvert par le restaurateur : nouveaux créneaux (et contenu si besoin) ; le devis
   * repasse « à planifier » avec un nouveau délai.
   */
  async reviseQuote(
    assignmentId: string,
    userId: string,
    input: CreateQuoteDto,
    now = new Date(),
  ): Promise<QuoteDto> {
    const { request } = await this.assignments.requireArrived(
      assignmentId,
      userId,
    );
    const existing = await this.prisma.client.quote.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    if (!existing) throw QUOTE_NOT_FOUND();
    // Nouvelle version : le technicien n'est plus sur place, elle porte toujours des créneaux
    this.checkSlots({ slots: input.slots }, now);
    const settings = await this.settings.current();
    const schedulingDeadline = new Date(
      now.getTime() + settings.schedulingHours * 3_600_000,
    );
    const notices = await this.prisma.client.$transaction(async (tx) => {
      const quote = await this.lock(tx, existing.id);
      const { status, notices: list } = await this.applyDeadlines(
        tx,
        quote,
        settings,
        now,
      );
      if (status !== 'REOPENED') throw NOT_ALLOWED(status);
      const number = quote.currentVersion + 1;
      await this.createVersion(
        tx,
        quote,
        number,
        input,
        request.travelFeeCents ?? 0,
        request.currency ?? 'EUR',
        userId,
      );
      await tx.quote.update({
        where: { id: quote.id },
        data: {
          status: 'TO_SCHEDULE',
          currentVersion: number,
          schedulingDeadline,
        },
      });
      await this.addHistory(tx, quote, 'REOPENED', 'TO_SCHEDULE', userId);
      list.push({
        recipient: quote.requestedBy,
        input: {
          type: 'quote.revised',
          title: 'Nouveaux créneaux proposés',
          body: `Le technicien a mis à jour son devis. Vous avez jusqu’à ${when(schedulingDeadline)} pour choisir un créneau ou le refuser.`,
          link: `/demandes/${quote.serviceRequestId}`,
          data: {
            service_request_id: quote.serviceRequestId,
            quote_id: quote.id,
          },
          dedupeKey: `quote.revised:${quote.id}:${number}`,
          email: true,
        },
      });
      return list;
    });
    await this.send(notices);
    return this.read(existing.id, { kind: 'technician', userId });
  }

  /**
   * Créneaux d'un devis à planifier envoyé sans créneau (réparation proposée tout de suite) : ajoutés à la version
   * en vigueur, prix inchangé ; le restaurateur a de nouveau le délai de planification pour choisir ou refuser.
   */
  async proposeSlots(
    assignmentId: string,
    userId: string,
    input: ProposeQuoteSlotsDto,
    now = new Date(),
  ): Promise<QuoteDto> {
    await this.assignments.requireArrived(assignmentId, userId);
    const existing = await this.prisma.client.quote.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    if (!existing) throw QUOTE_NOT_FOUND();
    this.checkSlots({ slots: input.slots }, now);
    const settings = await this.settings.current();
    const schedulingDeadline = new Date(
      now.getTime() + settings.schedulingHours * 3_600_000,
    );
    const notices = await this.prisma.client.$transaction(async (tx) => {
      const quote = await this.lock(tx, existing.id);
      const { status, notices: list } = await this.applyDeadlines(
        tx,
        quote,
        settings,
        now,
      );
      const version = quote.versions[0];
      if (
        !technicianActions(
          status,
          version.slots.length > 0,
          customerSlotState(quote, now),
        ).includes('propose_slots')
      )
        throw NOT_ALLOWED(status);
      const known = new Set(version.slots.map((s) => s.startsAt.getTime()));
      if (input.slots.some((s) => known.has(Date.parse(s.starts_at))))
        throw invalid(
          'Un de ces créneaux est déjà proposé',
          'invalid_quote_slots',
        );
      await tx.quoteSlot.createMany({
        data: input.slots.map((slot) => ({
          organizationId: quote.organizationId,
          technicianOrganizationId: quote.technicianOrganizationId,
          quoteVersionId: version.id,
          startsAt: new Date(slot.starts_at),
          endsAt: new Date(slot.ends_at),
        })),
      });
      await tx.quote.update({
        where: { id: quote.id },
        // Ces créneaux répondent à celui du restaurateur, qui n'est plus en attente
        data: { schedulingDeadline, ...NO_CUSTOMER_SLOT },
      });
      list.push({
        recipient: quote.requestedBy,
        input: {
          type: 'quote.revised',
          title: 'Créneaux proposés',
          body: `Le technicien propose ses créneaux pour la réparation. Vous avez jusqu’à ${when(schedulingDeadline)} pour en choisir un ou refuser le devis.`,
          link: `/demandes/${quote.serviceRequestId}`,
          data: {
            service_request_id: quote.serviceRequestId,
            quote_id: quote.id,
          },
          dedupeKey: `quote.slots_proposed:${quote.id}:${now.getTime()}`,
          email: true,
        },
      });
      return list;
    });
    await this.send(notices);
    return this.read(existing.id, { kind: 'technician', userId });
  }

  /**
   * Créneau du restaurateur accepté par le technicien : il rejoint ceux du devis et l'intervention est planifiée.
   * Les heures acceptées sont vérifiées : le restaurateur a pu en proposer d'autres entre-temps.
   */
  async acceptSlot(
    assignmentId: string,
    userId: string,
    input: QuoteSlotInputDto,
    now = new Date(),
  ): Promise<QuoteDto> {
    await this.assignments.requireArrived(assignmentId, userId);
    const existing = await this.prisma.client.quote.findUnique({
      where: { assignmentId },
      select: { id: true },
    });
    if (!existing) throw QUOTE_NOT_FOUND();
    const settings = await this.settings.current();
    const { notices, error } = await this.prisma.client.$transaction(
      async (tx) => {
        const quote = await this.lock(tx, existing.id);
        const { status, notices: list } = await this.applyDeadlines(
          tx,
          quote,
          settings,
          now,
        );
        const startsAt = quote.customerSlotStartsAt;
        const endsAt = quote.customerSlotEndsAt;
        const version = quote.versions[0];
        if (status !== 'TO_SCHEDULE' || !startsAt || !endsAt) {
          // Les délais écoulés sont enregistrés malgré le refus de l'action
          if (list.length) return { notices: list, error: NOT_ALLOWED(status) };
          throw NOT_ALLOWED(status);
        }
        if (
          startsAt.getTime() !== Date.parse(input.starts_at) ||
          endsAt.getTime() !== Date.parse(input.ends_at)
        )
          throw conflict(
            'Le client a proposé un autre créneau entre-temps',
            'quote_slot_changed',
          );
        if (startsAt <= now)
          throw conflict('Ce créneau est déjà passé', 'quote_slot_past');
        const slot = await tx.quoteSlot.create({
          data: {
            organizationId: quote.organizationId,
            technicianOrganizationId: quote.technicianOrganizationId,
            quoteVersionId: version.id,
            startsAt,
            endsAt,
          },
        });
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            status: 'SCHEDULED',
            chosenSlotId: slot.id,
            ...NO_CUSTOMER_SLOT,
          },
        });
        await this.addHistory(tx, quote, 'TO_SCHEDULE', 'SCHEDULED', userId);
        await this.recordAudit(tx, quote, AuditAction.QuoteSlotChosen, userId, {
          version: quote.currentVersion,
          slot_id: slot.id,
          starts_at: startsAt.toISOString(),
          total_cents: version.totalCents,
          proposed_by: 'customer',
        });
        list.push({
          recipient: quote.requestedBy,
          input: {
            type: 'quote.slot_accepted',
            title: 'Créneau accepté',
            body: `Le technicien accepte votre créneau : intervention prévue le ${when(startsAt)}.`,
            link: `/demandes/${quote.serviceRequestId}`,
            data: {
              service_request_id: quote.serviceRequestId,
              quote_id: quote.id,
            },
            dedupeKey: `quote.slot_accepted:${quote.id}:${slot.id}`,
            email: true,
          },
        });
        return { notices: list, error: null };
      },
    );
    await this.send(notices);
    if (error) throw error;
    return this.read(existing.id, { kind: 'technician', userId });
  }

  // ------------------------------------------------------------------ devis : restaurateur

  async quoteForRequest(
    serviceRequestId: string,
    access: OrganizationAccess,
  ): Promise<QuoteDto> {
    const quote = await this.prisma.client.quote.findFirst({
      where: { serviceRequestId },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      select: { id: true },
    });
    if (!quote) throw QUOTE_NOT_FOUND();
    return this.read(quote.id, customerViewer(access));
  }

  async get(quoteId: string, access: OrganizationAccess): Promise<QuoteDto> {
    return this.read(quoteId, customerViewer(access));
  }

  /** Intervention immédiate : le technicien poursuit ; le déplacement est compris dans le total (R05). */
  accept(quoteId: string, access: OrganizationAccess, userId: string) {
    return this.decide(
      quoteId,
      access,
      userId,
      'accept',
      async (tx, quote, now) => {
        if (!quote.versions[0]?.immediateAvailable)
          throw conflict(
            'Le technicien ne peut pas intervenir tout de suite : choisir de planifier ou refuser',
            'immediate_not_available',
          );
        await tx.quote.update({
          where: { id: quote.id },
          data: { status: 'ACCEPTED', travelFeeIncluded: true, decidedAt: now },
        });
        await this.addHistory(tx, quote, 'SUBMITTED', 'ACCEPTED', userId);
        await this.recordAudit(tx, quote, AuditAction.QuoteAccepted, userId, {
          version: quote.currentVersion,
          total_cents: quote.versions[0].totalCents,
          travel_fee_cents: quote.versions[0].travelFeeCents,
          travel_fee_included: true,
        });
        return {
          type: 'quote.accepted',
          title: 'Devis accepté : intervention immédiate',
          body: 'Le restaurateur accepte votre devis : vous pouvez réparer tout de suite.',
        };
      },
    );
  }

  /** À planifier : déplacement prélevé seul ; `scheduling_hours` pour choisir un créneau ou refuser (R05). */
  schedule(quoteId: string, access: OrganizationAccess, userId: string) {
    return this.decide(
      quoteId,
      access,
      userId,
      'schedule',
      async (tx, quote, now, settings) => {
        const schedulingDeadline = new Date(
          now.getTime() + settings.schedulingHours * 3_600_000,
        );
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            status: 'TO_SCHEDULE',
            travelFeeIncluded: false,
            decidedAt: now,
            schedulingDeadline,
          },
        });
        await this.addHistory(tx, quote, 'SUBMITTED', 'TO_SCHEDULE', userId);
        return {
          type: 'quote.to_schedule',
          title: 'Devis à planifier',
          body: quote.versions[0]?.slots.length
            ? `Le restaurateur choisit de planifier la réparation : il choisira l’un de vos créneaux avant le ${when(schedulingDeadline)}.`
            : `Le restaurateur choisit de planifier la réparation : proposez-lui vos créneaux avant le ${when(schedulingDeadline)}.`,
          email: !quote.versions[0]?.slots.length,
        };
      },
    );
  }

  /** Refus (déplacement prélevé seul), possible aussi pour un devis à planifier. */
  refuse(
    quoteId: string,
    access: OrganizationAccess,
    userId: string,
    reason: string | null,
  ) {
    // Contexte « interventions » en plus de l'utilisateur : la clôture touche l'affectation et l'historique de
    // l'équipement, que le restaurateur ne peut pas modifier seul (RLS).
    return asInterventionsSystem(() =>
      this.decide(quoteId, access, userId, 'refuse', async (tx, quote, now) => {
        const from = quote.status as QuoteStatusValue;
        await tx.quote.update({
          where: { id: quote.id },
          data:
            from === 'SUBMITTED'
              ? { status: 'REFUSED', travelFeeIncluded: false, decidedAt: now }
              : { status: 'REFUSED' },
        });
        await this.addHistory(tx, quote, from, 'REFUSED', userId, reason);
        // Devis refusé : demande clôturée, le technicien n'est plus affecté (2026-12-10) ; le constat du
        // diagnostic entre dans l'historique de l'équipement, comme pour une clôture avec le seul rapport.
        const closed = await this.assignments.closeAfterRefusal(
          tx,
          {
            id: quote.assignmentId,
            serviceRequestId: quote.serviceRequestId,
            organizationId: quote.organizationId,
          },
          userId,
          now,
        );
        if (closed) await this.recordClosure(tx, quote, userId, now);
        await this.recordAudit(tx, quote, AuditAction.QuoteRefused, userId, {
          version: quote.currentVersion,
          from_status: from,
          reason,
        });
        return {
          type: 'quote.refused',
          title: 'Devis refusé',
          body: reason
            ? `Le restaurateur a refusé votre devis : « ${reason} ». La demande est clôturée.`
            : 'Le restaurateur a refusé votre devis. La demande est clôturée.',
        };
      }),
    );
  }

  /** Créneau choisi parmi ceux de la version en vigueur : devis accepté pour une intervention planifiée. */
  chooseSlot(
    quoteId: string,
    access: OrganizationAccess,
    userId: string,
    slotId: string,
  ) {
    return this.decide(
      quoteId,
      access,
      userId,
      'choose_slot',
      async (tx, quote, now) => {
        const slot = quote.versions[0]?.slots.find((s) => s.id === slotId);
        if (!slot)
          throw invalid(
            'Ce créneau ne fait pas partie du devis en vigueur',
            'invalid_quote_slot',
          );
        if (slot.startsAt <= now)
          throw conflict('Ce créneau est déjà passé', 'quote_slot_past');
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            status: 'SCHEDULED',
            chosenSlotId: slot.id,
            ...NO_CUSTOMER_SLOT,
          },
        });
        await this.addHistory(tx, quote, 'TO_SCHEDULE', 'SCHEDULED', userId);
        await this.recordAudit(tx, quote, AuditAction.QuoteSlotChosen, userId, {
          version: quote.currentVersion,
          slot_id: slot.id,
          starts_at: slot.startsAt.toISOString(),
          total_cents: quote.versions[0].totalCents,
        });
        return {
          type: 'quote.slot_chosen',
          title: 'Créneau choisi',
          body: `Le restaurateur a choisi le créneau du ${when(slot.startsAt)}.`,
        };
      },
    );
  }

  /**
   * Créneau proposé par le restaurateur (un seul à la fois, une nouvelle proposition remplace la précédente) : le
   * technicien l'accepte ou en propose d'autres. Comme pour ses créneaux, le délai de planification repart.
   */
  proposeSlot(
    quoteId: string,
    access: OrganizationAccess,
    userId: string,
    input: QuoteSlotInputDto,
  ) {
    return this.decide(
      quoteId,
      access,
      userId,
      'propose_slot',
      async (tx, quote, now, settings) => {
        const startsAt = new Date(input.starts_at);
        const endsAt = new Date(input.ends_at);
        const problem = slotsProblem(
          [{ starts_at: startsAt, ends_at: endsAt }],
          now,
        );
        if (problem) throw invalid(problem, 'invalid_quote_slots');
        if (
          quote.versions[0]?.slots.some(
            (s) => s.startsAt.getTime() === startsAt.getTime(),
          )
        )
          throw invalid(
            'Le technicien propose déjà un créneau à cette heure : choisissez-le',
            'invalid_quote_slots',
          );
        const schedulingDeadline = new Date(
          now.getTime() + settings.schedulingHours * 3_600_000,
        );
        await tx.quote.update({
          where: { id: quote.id },
          data: {
            customerSlotStartsAt: startsAt,
            customerSlotEndsAt: endsAt,
            schedulingDeadline,
          },
        });
        return {
          type: 'quote.slot_requested',
          title: 'Créneau proposé par le client',
          body: `Le restaurateur propose le ${when(startsAt)}. Acceptez ce créneau ou proposez-en d’autres avant le ${when(schedulingDeadline)}.`,
          email: true,
        };
      },
    );
  }

  /**
   * Réouverture d'un devis expiré. Depuis R22 (2026-12-15) la demande est clôturée à l'expiration : la décision
   * n'est plus proposée et la route répond 409 (`request_closed` une fois la clôture faite).
   */
  reopen(quoteId: string, access: OrganizationAccess, userId: string) {
    return this.decide(quoteId, access, userId, 'reopen', async (tx, quote) => {
      await tx.quote.update({
        where: { id: quote.id },
        data: { status: 'REOPENED' },
      });
      await this.addHistory(tx, quote, 'EXPIRED', 'REOPENED', userId);
      return {
        type: 'quote.reopened',
        title: 'Devis rouvert',
        body: 'Le restaurateur a rouvert votre devis expiré : proposez de nouveaux créneaux.',
        email: true,
      };
    });
  }

  // ------------------------------------------------------------------ intervention (F16)

  /**
   * Nouveau code de démarrage (le précédent est perdu, erreurs remises à zéro) : devis planifié, intervention
   * non démarrée.
   */
  async renewStartCode(
    quoteId: string,
    access: OrganizationAccess,
  ): Promise<QuoteDto> {
    if (access.organization.status === 'SUSPENDED')
      throw conflict(
        'Organisation suspendue : aucune décision possible',
        'organization_suspended',
      );
    const quote = await this.prisma.client.$transaction(async (tx) => {
      const locked = await this.lock(tx, quoteId);
      await this.ensureOpen(tx, locked);
      if (locked.status !== 'SCHEDULED' || locked.intervention)
        throw NOT_ALLOWED(locked.status);
      return locked;
    });
    await this.startCodes.renewForAssignment(
      quote.assignmentId,
      quote.organizationId,
    );
    return this.get(quoteId, access);
  }

  /** Devis d'une affectation pour démarrer l'intervention : statut, version en vigueur, pièces prévues. */
  async findForIntervention(assignmentId: string): Promise<{
    id: string;
    status: QuoteStatusValue;
    version: number;
    parts: { label: string; quantity: number }[];
  } | null> {
    const quote = await this.prisma.client.quote.findUnique({
      where: { assignmentId },
      include: QUOTE_INCLUDE,
    });
    if (!quote) return null;
    return {
      id: quote.id,
      status: quote.status as QuoteStatusValue,
      version: quote.currentVersion,
      parts: (quote.versions[0]?.lines ?? [])
        .filter((line) => line.kind === 'PART')
        .map((line) => ({
          label: line.label,
          quantity: line.quantity.toNumber(),
        })),
    };
  }

  // ------------------------------------------------------------------ délais (worker)

  /**
   * Applique les délais écoulés (choix, planification), puis clôt pour de bon les demandes dont le devis a expiré
   * (R22) ; renvoie le nombre de devis traités.
   */
  async sweep(now = new Date()): Promise<number> {
    const due = await asQuotesSystem(
      async () =>
        await this.prisma.client.quote.findMany({
          where: {
            OR: [
              { status: 'SUBMITTED', decisionDeadline: { lte: now } },
              { status: 'TO_SCHEDULE', schedulingDeadline: { lte: now } },
            ],
          },
          select: { id: true, serviceRequestId: true },
          orderBy: { decisionDeadline: 'asc' },
          take: 200,
        }),
    );
    let count = 0;
    if (due.length) {
      const settings = await this.settings.current();
      for (const { id, serviceRequestId } of due) {
        try {
          const notices = await asQuotesSystem(
            async () =>
              await this.prisma.client.$transaction(
                async (tx) =>
                  (
                    await this.applyDeadlines(
                      tx,
                      await this.lock(tx, id),
                      settings,
                      now,
                    )
                  ).notices,
              ),
          );
          await this.changes.requestChanged(serviceRequestId);
          await this.send(notices);
          count += 1;
        } catch (error) {
          this.logger.error(
            `Délais du devis ${id} non appliqués : ${(error as Error).message}`,
          );
        }
      }
    }
    await this.closeExpired(now);
    return count;
  }

  /**
   * R22 (2026-12-15) : un devis expiré clôt la demande pour de bon (pas de réouverture). Contexte système
   * « interventions » (statut de la demande, fin de l'affectation, historique de l'équipement), séparé de la
   * transaction du délai : une clôture manquée est reprise au passage suivant.
   */
  private async closeExpired(now: Date): Promise<number> {
    const expired = await asInterventionsSystem(
      async () =>
        await this.prisma.client.quote.findMany({
          where: { status: 'EXPIRED', assignment: { status: 'ACTIVE' } },
          select: CLOSED_QUOTE_SELECT,
          take: 200,
        }),
    );
    let closed = 0;
    for (const quote of expired) {
      try {
        const done = await asInterventionsSystem(
          async () =>
            await this.prisma.client.$transaction(async (tx) => {
              const ok = await this.assignments.closeAfterRefusal(
                tx,
                {
                  id: quote.assignmentId,
                  serviceRequestId: quote.serviceRequestId,
                  organizationId: quote.organizationId,
                },
                null,
                now,
              );
              if (ok) await this.recordClosure(tx, quote, null, now);
              return ok;
            }),
        );
        if (done) {
          closed += 1;
          await this.changes.requestChanged(quote.serviceRequestId);
        }
      } catch (error) {
        this.logger.error(
          `Clôture de la demande du devis expiré ${quote.id} non faite : ${(error as Error).message}`,
        );
      }
    }
    return closed;
  }

  // ------------------------------------------------------------------ interne

  /**
   * Clôture après refus ou expiration (R22) : constat du diagnostic dans l'historique de l'équipement (rédigé par le
   * technicien), audit de la clôture (auteur : le restaurateur qui refuse, vide pour une expiration).
   */
  private async recordClosure(
    tx: Tx,
    quote: ClosedQuote,
    actorUserId: string | null,
    now: Date,
  ): Promise<void> {
    const [request, diagnosis] = await Promise.all([
      tx.serviceRequest.findUniqueOrThrow({
        where: { id: quote.serviceRequestId },
        select: { equipmentId: true },
      }),
      tx.diagnosticReport.findUnique({
        where: { assignmentId: quote.assignmentId },
        select: { findings: true },
      }),
    ]);
    if (diagnosis)
      await this.history.recordVerified(tx, {
        organizationId: quote.organizationId,
        equipmentId: request.equipmentId,
        kind: 'BREAKDOWN',
        occurredOn: parisDay(now),
        description: diagnosis.findings,
        replacedParts: null,
        interventionId: null,
        createdById: actorUserId ?? quote.technicianUserId,
      });
    await this.audit.record(
      {
        action: AuditAction.ServiceRequestClosed,
        resourceType: AuditResource.Assignment,
        resourceId: quote.assignmentId,
        organizationId: quote.organizationId,
        actorUserId,
        after: {
          service_request_id: quote.serviceRequestId,
          quote_status: actorUserId ? 'REFUSED' : 'EXPIRED',
        },
      },
      tx,
    );
  }

  private async decide(
    quoteId: string,
    access: OrganizationAccess,
    userId: string,
    action: string,
    apply: (
      tx: Tx,
      quote: QuoteRow,
      now: Date,
      settings: QuoteSetting,
    ) => Promise<{
      type: string;
      title: string;
      body: string;
      email?: boolean;
    }>,
  ): Promise<QuoteDto> {
    if (access.organization.status === 'SUSPENDED')
      throw conflict(
        'Organisation suspendue : aucune décision possible',
        'organization_suspended',
      );
    const settings = await this.settings.current();
    const now = new Date();
    const notices = await this.prisma.client.$transaction(async (tx) => {
      const quote = await this.lock(tx, quoteId);
      await this.ensureOpen(tx, quote);
      const { status, notices: list } = await this.applyDeadlines(
        tx,
        quote,
        settings,
        now,
      );
      if (
        !customerActions(
          status,
          quote.versions[0]?.immediateAvailable ?? false,
          (quote.versions[0]?.slots.length ?? 0) > 0,
        ).includes(action)
      ) {
        // Les délais écoulés sont enregistrés malgré le refus de l'action
        if (list.length) return { list, error: NOT_ALLOWED(status) };
        throw NOT_ALLOWED(status);
      }
      const message = await apply(tx, { ...quote, status }, now, settings);
      list.push({
        recipient: technicianRecipient(quote),
        input: {
          type: message.type,
          title: message.title,
          body: message.body,
          link: `/technicien/affectations/${quote.assignmentId}`,
          data: {
            service_request_id: quote.serviceRequestId,
            quote_id: quote.id,
          },
          dedupeKey: `${message.type}:${quote.id}:${now.getTime()}`,
          email: message.email ?? false,
        },
      });
      return { list, error: null };
    });
    await this.send(notices.list);
    if (notices.error) throw notices.error;
    return this.get(quoteId, access);
  }

  /** Lecture d'un devis (délais écoulés appliqués d'abord) pour un lecteur donné. */
  private async read(quoteId: string, viewer: Viewer): Promise<QuoteDto> {
    const current = await this.prisma.client.quote.findUnique({
      where: { id: quoteId },
      select: {
        serviceRequestId: true,
        status: true,
        decisionDeadline: true,
        schedulingDeadline: true,
      },
    });
    if (!current) throw QUOTE_NOT_FOUND();
    const now = new Date();
    const settings = await this.settings.current();
    if (
      deadlineSteps(
        { ...current, status: current.status as QuoteStatusValue },
        settings.schedulingHours,
        now,
      ).length
    ) {
      const notices = await this.prisma.client.$transaction(
        async (tx) =>
          (
            await this.applyDeadlines(
              tx,
              await this.lock(tx, quoteId),
              settings,
              now,
            )
          ).notices,
      );
      await this.changes.requestChanged(current.serviceRequestId);
      await this.send(notices);
    }
    const quote = await this.prisma.client.quote.findUniqueOrThrow({
      where: { id: quoteId },
      include: QUOTE_INCLUDE,
    });
    return toQuoteDto(quote, viewer);
  }

  /** Verrouille le devis (une décision à la fois) puis le lit. */
  private async lock(tx: Tx, id: string): Promise<QuoteRow> {
    await tx.$queryRaw`SELECT id FROM app.quotes WHERE id = ${id}::uuid FOR UPDATE`;
    const quote = await tx.quote.findUnique({
      where: { id },
      include: QUOTE_INCLUDE,
    });
    if (!quote) throw QUOTE_NOT_FOUND();
    return quote;
  }

  /** Demande clôturée (affectation terminée, F16) : plus aucune décision sur le devis. */
  private async ensureOpen(tx: Tx, quote: QuoteRow): Promise<void> {
    const assignment = await tx.assignment.findUnique({
      where: { id: quote.assignmentId },
      select: { status: true },
    });
    if (assignment?.status !== 'ACTIVE')
      throw conflict(
        'La demande est clôturée : le devis ne peut plus changer',
        'request_closed',
      );
  }

  /**
   * Délais écoulés (R05) : « à planifier » faute de choix (déplacement prélevé seul), puis expiré faute de créneau
   * ou de refus. Renvoie le statut obtenu et les notifications à envoyer après la transaction.
   */
  private async applyDeadlines(
    tx: Tx,
    quote: QuoteRow,
    settings: QuoteSetting,
    now: Date,
  ): Promise<{ status: QuoteStatusValue; notices: Notice[] }> {
    const steps = deadlineSteps(
      { ...quote, status: quote.status as QuoteStatusValue },
      settings.schedulingHours,
      now,
    );
    const notices: Notice[] = [];
    for (const step of steps) {
      await tx.quote.update({
        where: { id: quote.id },
        data:
          step.to === 'TO_SCHEDULE'
            ? {
                status: 'TO_SCHEDULE',
                travelFeeIncluded: false,
                decidedAt: quote.decisionDeadline,
                schedulingDeadline: step.schedulingDeadline,
              }
            : { status: 'EXPIRED' },
      });
      await this.addHistory(
        tx,
        quote,
        step.from,
        step.to,
        null,
        step.to === 'TO_SCHEDULE'
          ? 'Sans choix dans le délai'
          : 'Sans créneau choisi ni refus dans le délai',
      );
      notices.push(...deadlineNotices(quote, step));
    }
    return {
      status: steps.at(-1)?.to ?? (quote.status as QuoteStatusValue),
      notices,
    };
  }

  private async createVersion(
    tx: Tx,
    quote: QuoteKey,
    number: number,
    input: CreateQuoteDto,
    travelFeeCents: number,
    currency: string,
    userId: string,
  ): Promise<void> {
    const key = {
      organizationId: quote.organizationId,
      technicianOrganizationId: quote.technicianOrganizationId,
    };
    const totals = quoteTotals(input.lines);
    const version = await tx.quoteVersion.create({
      data: {
        ...key,
        quoteId: quote.id,
        number,
        immediateAvailable: input.immediate_available,
        note: input.note?.trim() || null,
        currency,
        subtotalCents: totals.subtotal_cents,
        vatCents: totals.vat_cents,
        totalCents: totals.total_cents,
        travelFeeCents,
        createdById: userId,
      },
    });
    await tx.quoteLine.createMany({
      data: input.lines.map((line, index) => ({
        ...key,
        quoteVersionId: version.id,
        position: index + 1,
        kind: line.kind,
        label: line.label.trim(),
        quantity: line.quantity.toFixed(2),
        unitPriceCents: line.unit_price_cents,
        vatRateBp: line.vat_rate_bp,
        totalCents: lineTotal(line),
      })),
    });
    await tx.quoteSlot.createMany({
      data: input.slots.map((slot) => ({
        ...key,
        quoteVersionId: version.id,
        startsAt: new Date(slot.starts_at),
        endsAt: new Date(slot.ends_at),
      })),
    });
  }

  private checkSlots(
    input: { slots: CreateQuoteDto['slots']; immediate_available?: boolean },
    now: Date,
  ): void {
    // Sans créneau seulement si la réparation est possible tout de suite : les créneaux viendront si le
    // restaurateur choisit de planifier (propose_slots).
    if (input.slots.length === 0 && !input.immediate_available)
      throw invalid('Proposez au moins un créneau', 'invalid_quote_slots');
    const problem = slotsProblem(
      input.slots.map((slot) => ({
        starts_at: new Date(slot.starts_at),
        ends_at: new Date(slot.ends_at),
      })),
      now,
    );
    if (problem) throw invalid(problem, 'invalid_quote_slots');
  }

  private async addHistory(
    tx: Tx,
    quote: QuoteKey,
    fromStatus: QuoteStatusValue | null,
    toStatus: QuoteStatusValue,
    actorUserId: string | null,
    reason: string | null = null,
  ): Promise<void> {
    await tx.quoteStatusHistory.create({
      data: {
        organizationId: quote.organizationId,
        technicianOrganizationId: quote.technicianOrganizationId,
        quoteId: quote.id,
        fromStatus,
        toStatus,
        actorUserId,
        reason,
      },
    });
  }

  private async recordAudit(
    tx: Tx,
    quote: QuoteRow,
    action: (typeof AuditAction)[keyof typeof AuditAction],
    userId: string,
    after: Record<string, unknown>,
  ): Promise<void> {
    await this.audit.record(
      {
        action,
        resourceType: AuditResource.Quote,
        resourceId: quote.id,
        organizationId: quote.organizationId,
        actorUserId: userId,
        after: { service_request_id: quote.serviceRequestId, ...after },
      },
      tx,
    );
  }

  private async user(id: string): Promise<NotificationRecipient> {
    return this.prisma.client.user.findUniqueOrThrow({
      where: { id },
      select: { id: true, email: true, firstName: true },
    });
  }

  /** Notifications après la transaction : un échec n'annule pas l'opération. */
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

/** Plus de créneau du restaurateur en attente : choisi, accepté ou remplacé par ceux du technicien. */
const NO_CUSTOMER_SLOT = {
  customerSlotStartsAt: null,
  customerSlotEndsAt: null,
} as const;

function customerSlotState(
  quote: Pick<QuoteRow, 'customerSlotStartsAt'>,
  now: Date,
): 'none' | 'pending' | 'past' {
  if (!quote.customerSlotStartsAt) return 'none';
  return quote.customerSlotStartsAt > now ? 'pending' : 'past';
}

function customerViewer(access: OrganizationAccess): Viewer {
  return {
    kind: 'customer',
    permissions: access.permissions,
    suspended: access.organization.status === 'SUSPENDED',
  };
}

function technicianRecipient(quote: QuoteRow): NotificationRecipient {
  return {
    id: quote.technicianUser.id,
    email: quote.technicianUser.email,
    firstName: quote.technicianUser.firstName,
  };
}

/** Notifications d'un délai écoulé, aux deux parties ; data.to_status sert à connaître le statut obtenu. */
export function deadlineNotices(quote: QuoteRow, step: DeadlineStep): Notice[] {
  const data = {
    service_request_id: quote.serviceRequestId,
    quote_id: quote.id,
  };
  const dedupe = `${quote.id}:${step.to}:${quote.currentVersion}`;
  if (step.to === 'TO_SCHEDULE')
    return [
      {
        recipient: quote.requestedBy,
        input: {
          type: 'quote.to_schedule',
          title: 'Devis à planifier',
          body: quote.versions[0]?.slots.length
            ? `Sans réponse de votre part, le devis est à planifier : choisissez un créneau ou refusez-le avant le ${step.schedulingDeadline ? when(step.schedulingDeadline) : 'la fin du délai'}. Le déplacement est facturé à part.`
            : 'Sans réponse de votre part, le devis est à planifier : le technicien va vous proposer des créneaux. Le déplacement est facturé à part.',
          link: `/demandes/${quote.serviceRequestId}`,
          data,
          dedupeKey: `quote.to_schedule:${dedupe}`,
          email: true,
        },
      },
      {
        recipient: technicianRecipient(quote),
        input: {
          type: 'quote.to_schedule',
          title: 'Devis à planifier',
          body: quote.versions[0]?.slots.length
            ? 'Le restaurateur n’a pas choisi dans le délai : le devis est à planifier.'
            : 'Le restaurateur n’a pas choisi dans le délai : le devis est à planifier, proposez-lui vos créneaux.',
          link: `/technicien/affectations/${quote.assignmentId}`,
          data,
          dedupeKey: `quote.to_schedule.technician:${dedupe}`,
          // Sans créneau, lui seul peut débloquer la suite : e-mail, comme quand le client choisit de planifier
          email: !quote.versions[0]?.slots.length,
        },
      },
    ];
  return [
    {
      recipient: quote.requestedBy,
      input: {
        type: 'quote.expired',
        title: 'Devis expiré',
        body: 'Aucun créneau n’a été convenu à temps : le devis a expiré et la demande est clôturée, sans autre frais que le déplacement. Créez une nouvelle demande si la panne persiste.',
        link: `/demandes/${quote.serviceRequestId}`,
        data,
        dedupeKey: `quote.expired:${dedupe}`,
        email: true,
      },
    },
    {
      recipient: technicianRecipient(quote),
      input: {
        type: 'quote.expired',
        title: 'Devis expiré',
        body: 'Aucun créneau n’a été convenu à temps : le devis a expiré et la mission est terminée.',
        link: `/technicien/affectations/${quote.assignmentId}`,
        data,
        dedupeKey: `quote.expired.technician:${dedupe}`,
      },
    },
  ];
}

function toDiagnosisDto(report: {
  id: string;
  serviceRequestId: string;
  assignmentId: string;
  causeIdentified: boolean;
  findings: string;
  authorId: string;
  createdAt: Date;
}): DiagnosisDto {
  return {
    id: report.id,
    service_request_id: report.serviceRequestId,
    assignment_id: report.assignmentId,
    cause_identified: report.causeIdentified,
    findings: report.findings,
    author_id: report.authorId,
    created_at: report.createdAt.toISOString(),
  };
}

function toQuoteDto(quote: QuoteRow, viewer: Viewer): QuoteDto {
  const version = quote.versions[0];
  const status = quote.status as QuoteStatusValue;
  let actions: string[] = [];
  if (
    viewer.kind === 'customer' &&
    !viewer.suspended &&
    viewer.permissions.has(QUOTE_APPROVE)
  )
    actions = [
      ...customerActions(
        status,
        version.immediateAvailable,
        version.slots.length > 0,
      ),
      ...(status === 'SCHEDULED' && !quote.intervention
        ? ['renew_start_code']
        : []),
    ];
  if (viewer.kind === 'technician' && viewer.userId === quote.technicianUserId)
    actions = technicianActions(
      status,
      version.slots.length > 0,
      customerSlotState(quote, new Date()),
    );
  const slot = (s: { id: string; startsAt: Date; endsAt: Date }) => ({
    id: s.id,
    starts_at: s.startsAt.toISOString(),
    ends_at: s.endsAt.toISOString(),
  });
  return {
    id: quote.id,
    service_request_id: quote.serviceRequestId,
    assignment_id: quote.assignmentId,
    status,
    technician: {
      id: quote.technicianUser.id,
      first_name: quote.technicianUser.firstName,
      last_name: quote.technicianUser.lastName,
    },
    version: {
      number: version.number,
      immediate_available: version.immediateAvailable,
      note: version.note,
      currency: version.currency,
      lines: version.lines.map((line) => ({
        position: line.position,
        kind: line.kind,
        label: line.label,
        quantity: line.quantity.toNumber(),
        unit_price_cents: line.unitPriceCents,
        vat_rate_bp: line.vatRateBp,
        total_cents: line.totalCents,
      })),
      slots: version.slots.map(slot),
      subtotal_cents: version.subtotalCents,
      vat_cents: version.vatCents,
      total_cents: version.totalCents,
      travel_fee_cents: version.travelFeeCents,
      total_with_travel_fee_cents: version.totalCents + version.travelFeeCents,
      created_at: version.createdAt.toISOString(),
    },
    start_code:
      viewer.kind === 'customer' &&
      status === 'SCHEDULED' &&
      quote.assignment.startCode &&
      !quote.intervention
        ? {
            code: quote.assignment.startCode.code,
            locked: quote.assignment.startCode.lockedAt !== null,
          }
        : null,
    decision_deadline: quote.decisionDeadline.toISOString(),
    scheduling_deadline: quote.schedulingDeadline?.toISOString() ?? null,
    chosen_slot: quote.chosenSlot ? slot(quote.chosenSlot) : null,
    customer_slot:
      status === 'TO_SCHEDULE' &&
      quote.customerSlotStartsAt &&
      quote.customerSlotEndsAt
        ? {
            starts_at: quote.customerSlotStartsAt.toISOString(),
            ends_at: quote.customerSlotEndsAt.toISOString(),
          }
        : null,
    travel_fee_included: quote.travelFeeIncluded,
    decided_at: quote.decidedAt?.toISOString() ?? null,
    history: quote.statusHistory.map((entry) => ({
      from_status: entry.fromStatus,
      to_status: entry.toStatus,
      actor_user_id: entry.actorUserId,
      reason: entry.reason,
      occurred_at: entry.occurredAt.toISOString(),
    })),
    allowed_actions: actions,
    created_at: quote.createdAt.toISOString(),
    updated_at: quote.updatedAt.toISOString(),
  };
}
