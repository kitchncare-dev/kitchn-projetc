import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type {
  ServiceRequestUrgency,
  TravelFeeSetting,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import type {
  TravelFeeSettingsDto,
  UpdateTravelFeeSettingsDto,
} from './dto/travel-fee.dto.js';
import {
  computeTravelFee,
  ZONE_DEPARTMENTS,
  zoneOf,
  type TravelFeeQuote,
} from './travel-fee.js';

export const PRICING_MANAGE = 'admin:pricing.manage';

const invalid = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

function toSettingsDto(settings: TravelFeeSetting): TravelFeeSettingsDto {
  return {
    id: settings.id,
    version: settings.version,
    currency: settings.currency,
    base_cents: settings.baseCents,
    min_cents: settings.minCents,
    max_cents: settings.maxCents,
    paris_coefficient: settings.parisCoefficient,
    inner_suburbs_coefficient: settings.innerSuburbsCoefficient,
    outer_suburbs_coefficient: settings.outerSuburbsCoefficient,
    urgent_coefficient: settings.urgentCoefficient,
    normal_coefficient: settings.normalCoefficient,
    scheduled_coefficient: settings.scheduledCoefficient,
    zones: ZONE_DEPARTMENTS,
    created_by: settings.createdById,
    created_at: settings.createdAt.toISOString(),
  };
}

/**
 * Tarification du déplacement (F13 B) : barème versionné (zone x urgence, borné), modifiable par l'administration.
 * Seul module qui écrit dans travel_fee_settings.
 */
@Injectable()
export class PricingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Frais de déplacement d'une adresse pour une urgence ; zone non desservie : 422. */
  async quote(
    address: { postalCode: string; countryCode: string },
    urgency: ServiceRequestUrgency,
  ): Promise<TravelFeeQuote> {
    const zone = zoneOf(address.postalCode, address.countryCode);
    if (!zone)
      throw invalid(
        'Cet établissement est hors des zones desservies (Paris, petite et grande couronne)',
        'zone_not_served',
      );
    return computeTravelFee(await this.currentSettings(), zone, urgency);
  }

  async settings(): Promise<TravelFeeSettingsDto> {
    return toSettingsDto(await this.currentSettings());
  }

  /** Nouvelle version du barème (les demandes déjà envoyées gardent leurs frais), auditée. */
  async updateSettings(
    input: UpdateTravelFeeSettingsDto,
    actorId: string,
  ): Promise<TravelFeeSettingsDto> {
    if (input.min_cents > input.max_cents)
      throw invalid(
        'Le minimum ne peut dépasser le maximum',
        'invalid_fee_bounds',
      );
    const created = await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.travelFeeSetting.findFirstOrThrow({
        orderBy: { version: 'desc' },
      });
      const next = await tx.travelFeeSetting.create({
        data: {
          version: current.version + 1,
          currency: current.currency,
          baseCents: input.base_cents,
          minCents: input.min_cents,
          maxCents: input.max_cents,
          parisCoefficient: input.paris_coefficient,
          innerSuburbsCoefficient: input.inner_suburbs_coefficient,
          outerSuburbsCoefficient: input.outer_suburbs_coefficient,
          urgentCoefficient: input.urgent_coefficient,
          normalCoefficient: input.normal_coefficient,
          scheduledCoefficient: input.scheduled_coefficient,
          createdById: actorId,
        },
      });
      await this.audit.record(
        {
          action: AuditAction.TravelFeeSettingsUpdated,
          resourceType: AuditResource.TravelFeeSettings,
          resourceId: next.id,
          actorUserId: actorId,
          before: toSettingsDto(current),
          after: toSettingsDto(next),
        },
        tx,
      );
      return next;
    });
    return toSettingsDto(created);
  }

  private currentSettings(): Promise<TravelFeeSetting> {
    return this.prisma.client.travelFeeSetting.findFirstOrThrow({
      orderBy: { version: 'desc' },
    });
  }
}
