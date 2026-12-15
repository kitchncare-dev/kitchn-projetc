import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { DispatchSetting } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  DispatchSettingsDto,
  UpdateDispatchSettingsDto,
} from './dto/dispatch-settings.dto.js';

export const DISPATCH_MANAGE = 'admin:dispatch.manage';

function toDto(settings: DispatchSetting): DispatchSettingsDto {
  return {
    id: settings.id,
    version: settings.version,
    zone_a_km: settings.zoneAKm,
    zone_b_km: settings.zoneBKm,
    urgent_wave_minutes: settings.urgentWaveMinutes,
    normal_wave_minutes: settings.normalWaveMinutes,
    scheduled_wave_minutes: settings.scheduledWaveMinutes,
    scheduled_cutoff_hours: settings.scheduledCutoffHours,
    price_increase_percent: settings.priceIncreasePercent,
    arrival_radius_m: settings.arrivalRadiusM,
    arrival_minutes: settings.arrivalMinutes,
    travel_fee_commission_percent: settings.travelFeeCommissionPercent,
    travel_speed_kmh: settings.travelSpeedKmh,
    travel_detour_percent: settings.travelDetourPercent,
    arrival_margin_minutes: settings.arrivalMarginMinutes,
    arrival_margin_percent: settings.arrivalMarginPercent,
    late_reply_minutes: settings.lateReplyMinutes,
    created_by: settings.createdById,
    created_at: settings.createdAt.toISOString(),
  };
}

/** Paramètres de la diffusion (F14), versionnés et audités. Seul service qui écrit dans dispatch_settings. */
@Injectable()
export class DispatchSettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  current(): Promise<DispatchSetting> {
    return this.prisma.client.dispatchSetting.findFirstOrThrow({
      orderBy: { version: 'desc' },
    });
  }

  async get(): Promise<DispatchSettingsDto> {
    return toDto(await this.current());
  }

  async update(
    input: UpdateDispatchSettingsDto,
    actorId: string,
  ): Promise<DispatchSettingsDto> {
    if (input.zone_a_km >= input.zone_b_km)
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'La zone A doit être plus petite que la zone B',
        'invalid_dispatch_zones',
      );
    const created = await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.dispatchSetting.findFirstOrThrow({
        orderBy: { version: 'desc' },
      });
      const next = await tx.dispatchSetting.create({
        data: {
          version: current.version + 1,
          zoneAKm: input.zone_a_km,
          zoneBKm: input.zone_b_km,
          urgentWaveMinutes: input.urgent_wave_minutes,
          normalWaveMinutes: input.normal_wave_minutes,
          scheduledWaveMinutes: input.scheduled_wave_minutes,
          scheduledCutoffHours: input.scheduled_cutoff_hours,
          priceIncreasePercent: input.price_increase_percent,
          arrivalRadiusM: input.arrival_radius_m,
          arrivalMinutes: input.arrival_minutes,
          travelFeeCommissionPercent:
            input.travel_fee_commission_percent ??
            current.travelFeeCommissionPercent,
          travelSpeedKmh: input.travel_speed_kmh ?? current.travelSpeedKmh,
          travelDetourPercent:
            input.travel_detour_percent ?? current.travelDetourPercent,
          arrivalMarginMinutes:
            input.arrival_margin_minutes ?? current.arrivalMarginMinutes,
          arrivalMarginPercent:
            input.arrival_margin_percent ?? current.arrivalMarginPercent,
          lateReplyMinutes:
            input.late_reply_minutes ?? current.lateReplyMinutes,
          createdById: actorId,
        },
      });
      await this.audit.record(
        {
          action: AuditAction.DispatchSettingsUpdated,
          resourceType: AuditResource.DispatchSettings,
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
