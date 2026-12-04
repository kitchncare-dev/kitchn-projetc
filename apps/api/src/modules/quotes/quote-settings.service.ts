import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { QuoteSetting } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  QuoteSettingsDto,
  QuoteSettingsInputDto,
} from './dto/quote.dto.js';

export const QUOTE_MANAGE = 'admin:quote.manage';

function toDto(settings: QuoteSetting): QuoteSettingsDto {
  return {
    id: settings.id,
    version: settings.version,
    decision_minutes: settings.decisionMinutes,
    scheduling_hours: settings.schedulingHours,
    created_by: settings.createdById,
    created_at: settings.createdAt.toISOString(),
  };
}

/** Délais des devis (F15, R05), versionnés et audités. Seul service qui écrit dans quote_settings. */
@Injectable()
export class QuoteSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  current(): Promise<QuoteSetting> {
    return this.prisma.client.quoteSetting.findFirstOrThrow({
      orderBy: { version: 'desc' },
    });
  }

  async get(): Promise<QuoteSettingsDto> {
    return toDto(await this.current());
  }

  async update(
    input: QuoteSettingsInputDto,
    actorId: string,
  ): Promise<QuoteSettingsDto> {
    const created = await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.quoteSetting.findFirstOrThrow({
        orderBy: { version: 'desc' },
      });
      const next = await tx.quoteSetting.create({
        data: {
          version: current.version + 1,
          decisionMinutes: input.decision_minutes,
          schedulingHours: input.scheduling_hours,
          createdById: actorId,
        },
      });
      await this.audit.record(
        {
          action: AuditAction.QuoteSettingsUpdated,
          resourceType: AuditResource.QuoteSettings,
          resourceId: next.id,
          actorUserId: actorId,
          before: toDto(current),
          after: toDto(next),
        },
        tx,
      );
      return next;
    });
    return toDto(created);
  }
}
