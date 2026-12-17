import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { asDispatchSystem } from '../../core/database/request-context.js';
import {
  OrganizationAccessService,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import type {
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
/** Tableau temporel : le mois choisi et les 11 précédents. */
const HISTORY_MONTHS = 12;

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
    const establishments = await this.access.accessibleEstablishmentIds(
      access,
      userId,
    );
    const scope: Prisma.ServiceRequestWhereInput = {
      organizationId: access.organization.id,
      deletedAt: null,
      ...(establishments ? { establishmentId: { in: establishments } } : {}),
    };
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

  private async summary(
    side: Side,
    month: string,
    scope: Prisma.ServiceRequestWhereInput,
    technician: { technicianUserId?: string },
  ): Promise<FinanceSummaryDto> {
    const months = [month];
    while (months.length < HISTORY_MONTHS)
      months.unshift(previousMonth(months[0]));
    const all = await this.operations(
      side,
      monthRange(months[0]).from,
      monthRange(month).to,
      scope,
      technician,
    );
    const byMonth = new Map<string, FinanceOperationDto[]>(
      months.map((m) => [m, []]),
    );
    for (const o of all)
      byMonth.get(currentParisMonth(new Date(o.occurred_at)))?.push(o);
    const operations = byMonth.get(month) ?? [];
    const previous = byMonth.get(months[months.length - 2]) ?? [];
    const sum = (
      rows: FinanceOperationDto[],
      pick: (o: FinanceOperationDto) => number | null,
    ) => rows.reduce((total, o) => total + (pick(o) ?? 0), 0);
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
      history: months.map((m) => {
        const rows = byMonth.get(m) ?? [];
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
      }),
      by_establishment: net
        ? []
        : group(
            operations,
            (o) => o.establishment_id,
            (o) => [o.establishment_name, o.city],
          ),
      by_equipment: net
        ? []
        : group(
            operations,
            (o) => o.equipment_id,
            (o) => [o.equipment_name, o.establishment_name],
          ),
      operations,
    };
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
