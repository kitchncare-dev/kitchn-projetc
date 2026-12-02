import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { requestContext } from '../../core/database/request-context.js';
import type { Tx } from '../../core/database/transaction.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import { Prisma, type AuditLog } from '../../generated/prisma/client.js';
import type { AuditActionCode, AuditResourceType } from './audit-actions.js';
import { redact } from './redact.js';

/** Une écriture du journal d'audit. */
export interface AuditEntry {
  action: AuditActionCode;
  resourceType: AuditResourceType;
  resourceId?: string | null;
  /** Auteur ; par défaut, l'utilisateur de la requête en cours (null : système ou anonyme). */
  actorUserId?: string | null;
  organizationId?: string | null;
  /** États avant et après : les champs sensibles sont masqués (redact). */
  before?: unknown;
  after?: unknown;
  reason?: string | null;
}

export interface AuditLogFilters {
  actorUserId?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  organizationId?: string;
  from?: Date;
  to?: Date;
}

function toJson(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  const clean = redact(value);
  return clean === null ? Prisma.DbNull : (clean as Prisma.InputJsonValue);
}

/**
 * Journal d'audit (F05) : seul module qui écrit dans audit_logs, en ajout seul.
 * Les autres modules appellent record(), dans leur transaction quand l'opération en a une :
 * l'écriture d'audit est alors annulée avec l'opération.
 */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async record(entry: AuditEntry, tx?: Tx): Promise<void> {
    const context = requestContext.getStore();
    const client = tx ?? this.prisma.client;
    // createMany : pas de RETURNING, la ligne n'a pas à être lisible par son auteur (RLS)
    await client.auditLog.createMany({
      data: [
        {
          actorUserId:
            entry.actorUserId === undefined
              ? (context?.userId ?? null)
              : entry.actorUserId,
          action: entry.action,
          resourceType: entry.resourceType,
          resourceId: entry.resourceId ?? null,
          organizationId: entry.organizationId ?? null,
          before: toJson(entry.before),
          after: toJson(entry.after),
          reason: entry.reason?.trim() || null,
          requestId: context?.requestId ?? null,
        },
      ],
    });
  }

  /** Consultation (back-office), du plus récent au plus ancien. */
  async list(
    filters: AuditLogFilters,
    page: Page,
  ): Promise<Paginated<AuditLog>> {
    const where: Prisma.AuditLogWhereInput = {
      actorUserId: filters.actorUserId,
      action: filters.action,
      resourceType: filters.resourceType,
      resourceId: filters.resourceId,
      organizationId: filters.organizationId,
      createdAt:
        filters.from || filters.to
          ? { gte: filters.from, lt: filters.to }
          : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.client.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.auditLog.count({ where }),
    ]);
    return { items, total };
  }
}
