import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { AppearanceSetting } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import {
  PALETTES,
  type AppearanceDto,
  type Palette,
  type UpdateAppearanceDto,
} from './dto/appearance.dto.js';

export const APPEARANCE_MANAGE = 'admin:appearance.manage';

function toPalette(value: string): Palette {
  return (PALETTES as readonly string[]).includes(value)
    ? (value as Palette)
    : 'cuivre';
}

function toDto(settings: AppearanceSetting): AppearanceDto {
  return {
    id: settings.id,
    version: settings.version,
    palette: toPalette(settings.palette),
    created_by: settings.createdById,
    created_at: settings.createdAt.toISOString(),
  };
}

/** Apparence du site (palette commune à tous les visiteurs), versionnée et auditée. Seul service qui écrit dans appearance_settings. */
@Injectable()
export class AppearanceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<AppearanceDto> {
    return toDto(
      await this.prisma.client.appearanceSetting.findFirstOrThrow({
        orderBy: { version: 'desc' },
      }),
    );
  }

  async update(
    input: UpdateAppearanceDto,
    actorId: string,
  ): Promise<AppearanceDto> {
    const created = await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.appearanceSetting.findFirstOrThrow({
        orderBy: { version: 'desc' },
      });
      const next = await tx.appearanceSetting.create({
        data: {
          version: current.version + 1,
          palette: input.palette,
          createdById: actorId,
        },
      });
      await this.audit.record(
        {
          action: AuditAction.AppearanceSettingsUpdated,
          resourceType: AuditResource.AppearanceSettings,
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
