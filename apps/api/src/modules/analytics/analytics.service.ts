import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  currentParisMonth,
  monthRange,
  previousMonth,
} from '../finances/finance-period.js';
import type { PlatformKpisDto } from './dto/platform-kpis.dto.js';
import {
  toNowKpis,
  toPeriodKpis,
  type PlatformKpisRow,
} from './platform-kpis.js';

/**
 * Indicateurs de la plateforme (F29) : agrégats seulement, lus par la fonction SQL app.platform_kpis
 * (SECURITY DEFINER, permission admin:analytics.read vérifiée aussi en base). Aucune table propre.
 */
@Injectable()
export class AnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  async platform(
    month: string | undefined,
    now: Date = new Date(),
  ): Promise<PlatformKpisDto> {
    const current = month ?? currentParisMonth(now);
    const previous = previousMonth(current);
    const [currentRow, previousRow] = await Promise.all([
      this.read(current, now),
      this.read(previous, now),
    ]);
    return {
      month: current,
      previous_month: previous,
      current: toPeriodKpis(currentRow),
      previous: toPeriodKpis(previousRow),
      now: toNowKpis(currentRow),
    };
  }

  private async read(month: string, now: Date): Promise<PlatformKpisRow> {
    const { from, to } = monthRange(month);
    const rows = await this.prisma.client.$queryRaw<PlatformKpisRow[]>`
      SELECT * FROM app.platform_kpis(${from}::timestamptz, ${to}::timestamptz, ${now}::timestamptz)`;
    const row = rows[0];
    if (!row) throw new Error('app.platform_kpis sans résultat');
    return row;
  }
}
