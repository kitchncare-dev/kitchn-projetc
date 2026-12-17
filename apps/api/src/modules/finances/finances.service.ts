import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { asDispatchSystem } from '../../core/database/request-context.js';
import {
  OrganizationAccessService,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import { financeCsv } from './finance-csv.js';
import type {
  FinanceGroupsDto,
  FinanceOperationsPageDto,
  FinanceHistoryDto,
  FinanceGroupDto,
  FinanceOperationDto,
  FinanceSummaryDto,
} from './dto/finances.dto.js';
import {
  currentParisMonth,
  monthRange,
  previousMonth,
} from './finance-period.js';

/** Garde-fou : un mois d'activité tient largement dans cette limite. */
const MAX_ROWS = 10_000;
/** Historique : mois par page, par défaut. */
const HISTORY_PAGE = 6;
/** Opérations par page, par défaut. */
const OPERATIONS_PAGE = 20;
/** Regroupements : les plus gros, le reste additionné dans « autres ». */
const TOP_GROUPS = 5;

const REQUEST_SELECT = {
  id: true,
  establishmentId: true,
  equipmentId: true,
  currency: true,
  travelFeeCents: true,
  equipmentSnapshot: true,
  establishmentSnapshot: true,
} satisfies Prisma.ServiceRequestSelect;

type RequestRow = Prisma.ServiceRequestGetPayload<{
  select: typeof REQUEST_SELECT;
}>;

type Side = 'customer' | 'technician';

export type FinanceWho = {
  side: Side;
  scope: Prisma.ServiceRequestWhereInput;
  technician: { technicianUserId?: string };
};

/**
 * Finances (F17, avant paiement) : montants engagés, calculés depuis l'existant, lecture seule sous RLS.
 * - Déplacement : dû dès l'arrivée validée (R01, R05) ; prix payé par le restaurateur = frais de la demande
 *   (frais de la demande, relance comprise), part du technicien = frais moins la commission (figée sur l'affectation).
 * - Réparation : devis accepté (immédiat) ou planifié (créneau choisi), version en vigueur ; sans commission.
 * Rien n'est encore prélevé : chaque ligne est « à prélever ». Quand F17 existera, ces pages liront les paiements.
 */
@Injectable()
export class FinancesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  async forCustomer(
    access: OrganizationAccess,
    userId: string,
    month: string | undefined,
    now = new Date(),
  ): Promise<FinanceSummaryDto> {
    const scope = await this.customerScope(access, userId);
    return this.summary('customer', month ?? currentParisMonth(now), scope, {});
  }

  async forTechnician(
    userId: string,
    month: string | undefined,
    now = new Date(),
  ): Promise<FinanceSummaryDto> {
    return this.summary(
      'technician',
      month ?? currentParisMonth(now),
      {},
      {
        technicianUserId: userId,
      },
    );
  }

  /** Opérations d'un mois, page par page (la liste complète ne part jamais avec le résumé). */
  async operationsPage(
    who: FinanceWho,
    query: { month?: string; limit?: number; offset?: number },
    now = new Date(),
  ): Promise<FinanceOperationsPageDto> {
    const rows = await this.monthOperations(
      who,
      query.month ?? currentParisMonth(now),
    );
    const offset = query.offset ?? 0;
    const limit = query.limit ?? OPERATIONS_PAGE;
    return { items: rows.slice(offset, offset + limit), total: rows.length };
  }

  /** Export CSV d'un mois, produit seulement quand la personne le demande. */
  async exportCsv(
    who: FinanceWho,
    month: string | undefined,
    now = new Date(),
  ): Promise<{ month: string; csv: string }> {
    const target = month ?? currentParisMonth(now);
    const rows = await this.monthOperations(who, target);
    return { month: target, csv: financeCsv(who.side, rows) };
  }

  /** Qui lit : restaurateur (périmètre de ses établissements) ou technicien (ses affectations). */
  async customer(
    access: OrganizationAccess,
    userId: string,
  ): Promise<FinanceWho> {
    return {
      side: 'customer',
      scope: await this.customerScope(access, userId),
      technician: {},
    };
  }

  technicianOf(userId: string): FinanceWho {
    return {
      side: 'technician',
      scope: {},
      technician: { technicianUserId: userId },
    };
  }

  private async monthOperations(who: FinanceWho, month: string) {
    const { from, to } = monthRange(month);
    return this.operations(who.side, from, to, who.scope, who.technician);
  }

  async historyForCustomer(
    access: OrganizationAccess,
    userId: string,
    query: { before?: string; limit?: number },
    now = new Date(),
  ): Promise<FinanceHistoryDto> {
    const scope = await this.customerScope(access, userId);
    return this.history('customer', query, now, scope, {});
  }

  async historyForTechnician(
    userId: string,
    query: { before?: string; limit?: number },
    now = new Date(),
  ): Promise<FinanceHistoryDto> {
    return this.history(
      'technician',
      query,
      now,
      {},
      {
        technicianUserId: userId,
      },
    );
  }

  private async customerScope(
    access: OrganizationAccess,
    userId: string,
  ): Promise<Prisma.ServiceRequestWhereInput> {
    const establishments = await this.access.accessibleEstablishmentIds(
      access,
      userId,
    );
    return {
      organizationId: access.organization.id,
      deletedAt: null,
      ...(establishments ? { establishmentId: { in: establishments } } : {}),
    };
  }

  private async summary(
    side: Side,
    month: string,
    scope: Prisma.ServiceRequestWhereInput,
    technician: { technicianUserId?: string },
  ): Promise<FinanceSummaryDto> {
    const before = previousMonth(month);
    const all = await this.operations(
      side,
      monthRange(before).from,
      monthRange(month).to,
      scope,
      technician,
    );
    const operations = all.filter((o) => inMonth(o, month));
    const previous = all.filter((o) => inMonth(o, before));
    const repairs = operations.filter((o) => o.kind === 'REPAIR');
    const net = side === 'technician';
    return {
      month,
      currency: 'EUR',
      total_cents: sum(operations, (o) => o.amount_cents),
      travel_cents: sum(
        operations.filter((o) => o.kind === 'TRAVEL'),
        (o) => o.amount_cents,
      ),
      repair_cents: sum(repairs, (o) => o.amount_cents),
      repair_subtotal_cents: sum(repairs, (o) => o.subtotal_cents),
      repair_vat_cents: sum(repairs, (o) => o.vat_cents),
      net_total_cents: net ? sum(operations, (o) => o.net_cents) : null,
      net_travel_cents: net
        ? sum(
            operations.filter((o) => o.kind === 'TRAVEL'),
            (o) => o.net_cents,
          )
        : null,
      previous_total_cents: sum(previous, (o) => o.amount_cents),
      previous_net_total_cents: net ? sum(previous, (o) => o.net_cents) : null,
      breakdown: {
        travel_cents: sum(
          operations.filter((o) => o.kind === 'TRAVEL'),
          (o) => (net ? o.net_cents : o.amount_cents),
        ),
        parts_cents: sum(repairs, (o) => o.parts_cents),
        labor_cents: sum(repairs, (o) => o.labor_cents),
        other_cents: sum(repairs, (o) => o.other_cents),
      },
      operations_count: operations.length,
      by_establishment: net
        ? null
        : top(
            group(
              operations,
              (o) => o.establishment_id,
              (o) => [o.establishment_name, o.city],
            ),
          ),
      by_equipment: net
        ? null
        : top(
            group(
              operations,
              (o) => o.equipment_id,
              (o) => [o.equipment_name, o.establishment_name],
            ),
          ),
    };
  }

  /**
   * Historique par mois, du plus récent au plus ancien, page par page (`before` exclu, `limit` mois).
   * Ne descend jamais avant le premier mois d'activité : pas de pages de mois vides avant le début.
   */
  private async history(
    side: Side,
    query: { before?: string; limit?: number },
    now: Date,
    scope: Prisma.ServiceRequestWhereInput,
    technician: { technicianUserId?: string },
  ): Promise<FinanceHistoryDto> {
    const first = await this.firstMonth(side, scope, technician);
    const start = query.before
      ? previousMonth(query.before)
      : currentParisMonth(now);
    if (!first || start < first) return { items: [], next_before: null };
    const months = pageMonths(start, first, query.limit ?? HISTORY_PAGE);
    const oldest = months[months.length - 1];
    const all = await this.operations(
      side,
      monthRange(oldest).from,
      monthRange(start).to,
      scope,
      technician,
    );
    const net = side === 'technician';
    const items = months.map((m) => {
      const rows = all.filter((o) => inMonth(o, m));
      return {
        month: m,
        total_cents: sum(rows, (o) => o.amount_cents),
        net_total_cents: net ? sum(rows, (o) => o.net_cents) : null,
        travel_cents: sum(
          rows.filter((o) => o.kind === 'TRAVEL'),
          (o) => o.amount_cents,
        ),
        repair_cents: sum(
          rows.filter((o) => o.kind === 'REPAIR'),
          (o) => o.amount_cents,
        ),
        count: rows.length,
      };
    });
    return { items, next_before: oldest > first ? oldest : null };
  }

  /** Premier mois d'activité (arrivée validée ou devis accepté), heure de Paris ; null sans aucune activité. */
  private async firstMonth(
    side: Side,
    scope: Prisma.ServiceRequestWhereInput,
    technician: { technicianUserId?: string },
  ): Promise<string | null> {
    const customer = side === 'customer';
    const [travel, repair] = await Promise.all([
      this.prisma.client.assignment.findFirst({
        where: {
          ...technician,
          arrivalConfirmedAt: { not: null },
          ...(customer ? { serviceRequest: scope } : {}),
        },
        orderBy: { arrivalConfirmedAt: 'asc' },
        select: { arrivalConfirmedAt: true },
      }),
      this.prisma.client.quoteStatusHistory.findFirst({
        where: {
          toStatus: { in: ['ACCEPTED', 'SCHEDULED'] },
          quote: {
            ...technician,
            status: { in: ['ACCEPTED', 'SCHEDULED'] },
            ...(customer ? { serviceRequest: scope } : {}),
          },
        },
        orderBy: { occurredAt: 'asc' },
        select: { occurredAt: true },
      }),
    ]);
    const dates = [travel?.arrivalConfirmedAt, repair?.occurredAt].filter(
      (d): d is Date => d instanceof Date,
    );
    if (!dates.length) return null;
    return currentParisMonth(
      new Date(Math.min(...dates.map((d) => d.getTime()))),
    );
  }

  private async operations(
    side: Side,
    from: Date,
    to: Date,
    scope: Prisma.ServiceRequestWhereInput,
    technician: { technicianUserId?: string },
  ): Promise<FinanceOperationDto[]> {
    const [travels, accepted] = await Promise.all([
      this.prisma.client.assignment.findMany({
        where: {
          ...technician,
          arrivalConfirmedAt: { gte: from, lt: to },
          ...(side === 'customer' ? { serviceRequest: scope } : {}),
        },
        select: {
          id: true,
          arrivalConfirmedAt: true,
          technicianFeeCents: true,
          serviceRequestId: true,
        },
        orderBy: [{ arrivalConfirmedAt: 'desc' }, { id: 'asc' }],
        take: MAX_ROWS,
      }),
      // Date d'engagement : passage à ACCEPTED ou SCHEDULED, pour un devis qui l'est toujours
      this.prisma.client.quoteStatusHistory.findMany({
        where: {
          toStatus: { in: ['ACCEPTED', 'SCHEDULED'] },
          occurredAt: { gte: from, lt: to },
          quote: {
            ...technician,
            status: { in: ['ACCEPTED', 'SCHEDULED'] },
            ...(side === 'customer' ? { serviceRequest: scope } : {}),
          },
        },
        select: {
          id: true,
          occurredAt: true,
          quote: {
            select: {
              assignmentId: true,
              serviceRequestId: true,
              currentVersion: true,
              versions: {
                select: {
                  number: true,
                  lines: { select: { kind: true, totalCents: true } },
                  subtotalCents: true,
                  vatCents: true,
                  totalCents: true,
                },
              },
            },
          },
        },
        orderBy: [{ occurredAt: 'desc' }, { id: 'asc' }],
        take: MAX_ROWS,
      }),
    ]);

    const customer = side === 'customer';
    const requests = await this.requests(customer, [
      ...travels.map((a) => a.serviceRequestId),
      ...accepted.map((h) => h.quote.serviceRequestId),
    ]);
    const rows: FinanceOperationDto[] = [];
    for (const a of travels) {
      const request = requests.get(a.serviceRequestId);
      if (!request) continue;
      rows.push(
        line(request, customer, {
          id: `travel-${a.id}`,
          kind: 'TRAVEL',
          occurredAt: a.arrivalConfirmedAt!,
          assignmentId: a.id,
          amount: request.travelFeeCents ?? 0,
          subtotal: null,
          natures: null,
          vat: null,
          net: a.technicianFeeCents ?? request.travelFeeCents ?? 0,
        }),
      );
    }
    // Un devis passé par ACCEPTED puis SCHEDULED (ou l'inverse) ne compte qu'une fois
    const seen = new Set<string>();
    for (const h of accepted) {
      if (seen.has(h.quote.assignmentId)) continue;
      seen.add(h.quote.assignmentId);
      const version = h.quote.versions.find(
        (v) => v.number === h.quote.currentVersion,
      );
      const request = requests.get(h.quote.serviceRequestId);
      if (!version || !request) continue;
      rows.push(
        line(request, customer, {
          id: `repair-${h.quote.assignmentId}`,
          kind: 'REPAIR',
          occurredAt: h.occurredAt,
          assignmentId: h.quote.assignmentId,
          amount: version.totalCents,
          subtotal: version.subtotalCents,
          natures: natures(version.lines, version.totalCents),
          vat: version.vatCents,
          net: version.totalCents,
        }),
      );
    }
    rows.sort(
      (a, b) =>
        b.occurred_at.localeCompare(a.occurred_at) || a.id.localeCompare(b.id),
    );
    return rows;
  }

  /**
   * Instantanés des demandes. Restaurateur : sous RLS (périmètre déjà filtré). Technicien : il ne lit plus une
   * demande clôturée sous RLS ; lecture système limitée aux demandes de ses propres affectations et devis,
   * eux-mêmes lus sous RLS (comme la mini-carte).
   */
  private async requests(
    customer: boolean,
    ids: string[],
  ): Promise<Map<string, RequestRow>> {
    const unique = [...new Set(ids)];
    if (!unique.length) return new Map();
    // async : la requête Prisma (paresseuse) doit partir dans le contexte système
    const read = async () =>
      await this.prisma.client.serviceRequest.findMany({
        where: { id: { in: unique } },
        select: REQUEST_SELECT,
      });
    const rows = customer ? await read() : await asDispatchSystem(read);
    return new Map(rows.map((row) => [row.id, row]));
  }
}

/** Mois d'une page d'historique : de `start` en remontant, `limit` au plus, jamais avant `first`. */
export function pageMonths(
  start: string,
  first: string,
  limit: number,
): string[] {
  if (start < first) return [];
  const months = [start];
  while (months.length < limit) {
    const previous = previousMonth(months[months.length - 1]);
    if (previous < first) break;
    months.push(previous);
  }
  return months;
}

const sum = (
  rows: FinanceOperationDto[],
  pick: (o: FinanceOperationDto) => number | null,
) => rows.reduce((total, o) => total + (pick(o) ?? 0), 0);

const inMonth = (o: FinanceOperationDto, month: string) =>
  currentParisMonth(new Date(o.occurred_at)) === month;

function line(
  request: RequestRow,
  customer: boolean,
  op: {
    id: string;
    kind: FinanceOperationDto['kind'];
    occurredAt: Date;
    assignmentId: string;
    amount: number;
    subtotal: number | null;
    natures: Natures | null;
    vat: number | null;
    net: number;
  },
): FinanceOperationDto {
  const equipment = (request.equipmentSnapshot ?? {}) as {
    display_name?: string;
  };
  const place = (request.establishmentSnapshot ?? {}) as {
    name?: string;
    city?: string;
  };
  return {
    id: op.id,
    kind: op.kind,
    status: 'TO_COLLECT',
    occurred_at: op.occurredAt.toISOString(),
    service_request_id: request.id,
    assignment_id: op.assignmentId,
    establishment_id: customer ? request.establishmentId : null,
    establishment_name: place.name ?? '',
    city: place.city ?? '',
    equipment_id: customer ? request.equipmentId : null,
    equipment_name: equipment.display_name ?? 'Équipement',
    amount_cents: op.amount,
    subtotal_cents: op.subtotal,
    parts_cents: op.natures?.PART ?? null,
    labor_cents: op.natures?.LABOR ?? null,
    other_cents: op.natures?.OTHER ?? null,
    vat_cents: op.vat,
    net_cents: customer ? null : op.net,
  };
}

function group(
  rows: FinanceOperationDto[],
  key: (o: FinanceOperationDto) => string | null,
  label: (o: FinanceOperationDto) => [string, string],
): FinanceGroupDto[] {
  const groups = new Map<string, FinanceGroupDto>();
  for (const row of rows) {
    const id = key(row);
    if (!id) continue;
    const current = groups.get(id);
    if (current) {
      current.total_cents += row.amount_cents;
      current.count += 1;
    } else {
      const [name, detail] = label(row);
      groups.set(id, {
        id,
        name,
        detail,
        total_cents: row.amount_cents,
        count: 1,
      });
    }
  }
  return [...groups.values()].sort(
    (a, b) => b.total_cents - a.total_cents || a.name.localeCompare(b.name),
  );
}

export function top(groups: FinanceGroupDto[]): FinanceGroupsDto {
  const rest = groups.slice(TOP_GROUPS);
  return {
    items: groups.slice(0, TOP_GROUPS),
    others: rest.length
      ? {
          count: rest.length,
          total_cents: rest.reduce((t, g) => t + g.total_cents, 0),
        }
      : null,
  };
}

type Natures = Record<'PART' | 'LABOR' | 'OTHER', number>;

/**
 * Répartition TTC d'un devis par nature de ligne : le total TTC est réparti au prorata des montants HT des lignes,
 * la dernière ligne recevant le reste, pour que la somme retombe exactement sur le total du devis.
 */
export function natures(
  lines: { kind: 'PART' | 'LABOR' | 'OTHER'; totalCents: number }[],
  totalCents: number,
): Natures {
  const result: Natures = { PART: 0, LABOR: 0, OTHER: 0 };
  const subtotal = lines.reduce((t, l) => t + l.totalCents, 0);
  if (!lines.length || subtotal <= 0) {
    result.OTHER = totalCents;
    return result;
  }
  let given = 0;
  lines.forEach((line, index) => {
    const share =
      index === lines.length - 1
        ? totalCents - given
        : Math.round((totalCents * line.totalCents) / subtotal);
    given += share;
    result[line.kind] += share;
  });
  return result;
}
