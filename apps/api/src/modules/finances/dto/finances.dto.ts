import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

export class FinanceQueryDto {
  @ApiPropertyOptional({
    example: '2026-12',
    description:
      'Mois (AAAA-MM, heure de Paris) ; par défaut, le mois en cours',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'month doit être au format AAAA-MM',
  })
  month?: string;
}

export const FINANCE_OPERATION_KINDS = ['TRAVEL', 'REPAIR'] as const;
export const FINANCE_OPERATION_STATUSES = ['TO_COLLECT'] as const;

/** Montant engagé : déplacement dû (arrivée validée) ou devis accepté. */
export class FinanceOperationDto {
  @ApiProperty({ description: 'Identifiant stable de la ligne' }) id!: string;
  @ApiProperty({
    enum: FINANCE_OPERATION_KINDS,
    description:
      'TRAVEL : déplacement dû à l’arrivée ; REPAIR : devis accepté (immédiat ou créneau choisi)',
  })
  kind!: (typeof FINANCE_OPERATION_KINDS)[number];
  @ApiProperty({
    enum: FINANCE_OPERATION_STATUSES,
    description:
      'TO_COLLECT : engagé, pas encore prélevé (le paiement, F17, n’existe pas encore)',
  })
  status!: (typeof FINANCE_OPERATION_STATUSES)[number];
  @ApiProperty({
    format: 'date-time',
    description: 'Arrivée validée ou acceptation du devis',
  })
  occurred_at!: string;
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({ format: 'uuid' }) assignment_id!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Restaurateur seulement',
  })
  establishment_id!: string | null;
  @ApiProperty() establishment_name!: string;
  @ApiProperty() city!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Restaurateur seulement',
  })
  equipment_id!: string | null;
  @ApiProperty() equipment_name!: string;
  @ApiProperty({
    description: 'Montant payé par le restaurateur, TTC, en centimes',
  })
  amount_cents!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Hors taxes (devis seulement ; null : déplacement, TVA non détaillée)',
  })
  subtotal_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'TVA (devis seulement)',
  })
  vat_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Devis : part TTC des pièces (au prorata du HT)',
  })
  parts_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Devis : part TTC de la main-d’œuvre',
  })
  labor_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Devis : part TTC des autres lignes',
  })
  other_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Technicien : ce qu’il perçoit (déplacement moins la commission) ; null pour le restaurateur',
  })
  net_cents!: number | null;
}

export class FinanceGroupDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({
    description: 'Établissement de l’équipement (vide pour un établissement)',
  })
  detail!: string;
  @ApiProperty() total_cents!: number;
  @ApiProperty() count!: number;
}

/** Répartition du mois par nature (camembert). Technicien : le déplacement est sa part perçue. */
export class FinanceBreakdownDto {
  @ApiProperty() travel_cents!: number;
  @ApiProperty() parts_cents!: number;
  @ApiProperty() labor_cents!: number;
  @ApiProperty() other_cents!: number;
}

export class FinanceHistoryQueryDto {
  @ApiPropertyOptional({
    example: '2026-07',
    description:
      'Mois exclu : la page commence au mois précédent (curseur `next_before` de la page précédente) ; par défaut, mois en cours inclus',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'before doit être au format AAAA-MM',
  })
  before?: string;

  @ApiPropertyOptional({ minimum: 1, maximum: 24, default: 6 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(24)
  limit?: number;
}

/** Une ligne de l'historique par mois. */
export class FinanceMonthDto {
  @ApiProperty({ example: '2026-12' }) month!: string;
  @ApiProperty({ description: 'Total TTC' }) total_cents!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Technicien : total perçu',
  })
  net_total_cents!: number | null;
  @ApiProperty() travel_cents!: number;
  @ApiProperty() repair_cents!: number;
  @ApiProperty() count!: number;
}

export class FinanceOthersDto {
  @ApiProperty() count!: number;
  @ApiProperty() total_cents!: number;
}

export class FinanceGroupsDto {
  @ApiProperty({
    type: [FinanceGroupDto],
    description: 'Du plus cher au moins cher',
  })
  items!: FinanceGroupDto[];
  @ApiProperty({
    type: FinanceOthersDto,
    nullable: true,
    description: 'Au-delà des 5 premiers, additionnés',
  })
  others!: FinanceOthersDto | null;
}

export class FinanceSummaryDto {
  @ApiProperty({ example: '2026-12' }) month!: string;
  @ApiProperty({ example: 'EUR' }) currency!: string;
  @ApiProperty({ description: 'Total TTC du mois' }) total_cents!: number;
  @ApiProperty({ description: 'Dont déplacements' }) travel_cents!: number;
  @ApiProperty({ description: 'Dont devis acceptés (TTC)' })
  repair_cents!: number;
  @ApiProperty({ description: 'Devis acceptés hors taxes' })
  repair_subtotal_cents!: number;
  @ApiProperty({ description: 'TVA des devis acceptés' })
  repair_vat_cents!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Technicien : total perçu ; null pour le restaurateur',
  })
  net_total_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Technicien : déplacements perçus ; null pour le restaurateur',
  })
  net_travel_cents!: number | null;
  @ApiProperty({ description: 'Total TTC du mois précédent' })
  previous_total_cents!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Technicien : total perçu le mois précédent',
  })
  previous_net_total_cents!: number | null;
  @ApiProperty({ type: FinanceBreakdownDto }) breakdown!: FinanceBreakdownDto;
  @ApiProperty({
    description:
      'Nombre d’opérations du mois (la liste : route /finances/operations)',
  })
  operations_count!: number;
  @ApiProperty({
    type: FinanceGroupsDto,
    nullable: true,
    description:
      'Restaurateur : 5 établissements les plus chers, le reste additionné ; null pour le technicien',
  })
  by_establishment!: FinanceGroupsDto | null;
  @ApiProperty({
    type: FinanceGroupsDto,
    nullable: true,
    description:
      'Restaurateur : 5 équipements les plus chers, le reste additionné ; null pour le technicien',
  })
  by_equipment!: FinanceGroupsDto | null;
}

export class FinanceOperationsQueryDto extends FinanceQueryDto {
  @ApiPropertyOptional({ minimum: 1, maximum: 100, default: 20 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @ApiPropertyOptional({ minimum: 0, default: 0 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

export class FinanceOperationsPageDto {
  @ApiProperty({
    type: [FinanceOperationDto],
    description: 'De la plus récente à la plus ancienne',
  })
  items!: FinanceOperationDto[];
  @ApiProperty() total!: number;
}

export class FinanceHistoryDto {
  @ApiProperty({
    type: [FinanceMonthDto],
    description:
      'Mois, du plus récent au plus ancien (jamais avant le premier mois d’activité)',
  })
  items!: FinanceMonthDto[];
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Curseur de la page suivante (paramètre `before`) ; null : premier mois d’activité atteint',
  })
  next_before!: string | null;
}
