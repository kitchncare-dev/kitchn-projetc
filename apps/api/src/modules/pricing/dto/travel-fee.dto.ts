import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsInt, Max, Min } from 'class-validator';
import { TRAVEL_ZONES } from '../travel-fee.js';

const URGENCIES = ['URGENT', 'NORMAL', 'SCHEDULED'] as const;

const coefficient = (description: string) =>
  ApiProperty({
    minimum: 50,
    maximum: 300,
    example: 100,
    description: `${description} (en %, 100 = x1)`,
  });

/** Nouveau barème : toutes les valeurs, en centimes et en pourcentages. Crée une nouvelle version. */
export class UpdateTravelFeeSettingsDto {
  @ApiProperty({ example: 3500, description: 'Prix de base, en centimes' })
  @IsInt()
  @Min(1)
  @Max(100000)
  base_cents!: number;

  @ApiProperty({ example: 3500, description: 'Frais minimum, en centimes' })
  @IsInt()
  @Min(1)
  @Max(100000)
  min_cents!: number;

  @ApiProperty({ example: 7000, description: 'Frais maximum, en centimes' })
  @IsInt()
  @Min(1)
  @Max(100000)
  max_cents!: number;

  @coefficient('Paris')
  @IsInt()
  @Min(50)
  @Max(300)
  paris_coefficient!: number;

  @coefficient('Petite couronne (92, 93, 94)')
  @IsInt()
  @Min(50)
  @Max(300)
  inner_suburbs_coefficient!: number;

  @coefficient('Grande couronne (77, 78, 91, 95)')
  @IsInt()
  @Min(50)
  @Max(300)
  outer_suburbs_coefficient!: number;

  @coefficient('Urgente')
  @IsInt()
  @Min(50)
  @Max(300)
  urgent_coefficient!: number;

  @coefficient('Normale')
  @IsInt()
  @Min(50)
  @Max(300)
  normal_coefficient!: number;

  @coefficient('Planifiée')
  @IsInt()
  @Min(50)
  @Max(300)
  scheduled_coefficient!: number;
}

export class TravelFeeSettingsDto extends UpdateTravelFeeSettingsDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ example: 'EUR' }) currency!: string;
  @ApiProperty({
    type: Object,
    example: { PARIS: ['75'], INNER_SUBURBS: ['92', '93', '94'] },
    description: 'Départements de chaque zone',
  })
  zones!: Record<string, string[]>;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  created_by!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class TravelFeeEstimateQueryDto {
  @ApiProperty({ enum: URGENCIES })
  @IsIn(URGENCIES)
  urgency!: (typeof URGENCIES)[number];
}

export class TravelFeeQuoteDto {
  @ApiProperty() settings_version!: number;
  @ApiProperty({ enum: TRAVEL_ZONES }) zone!: string;
  @ApiProperty({ enum: URGENCIES }) urgency!: string;
  @ApiProperty() base_cents!: number;
  @ApiProperty() zone_coefficient!: number;
  @ApiProperty() urgency_coefficient!: number;
  @ApiProperty() min_cents!: number;
  @ApiProperty() max_cents!: number;
  @ApiProperty({ example: 4200 }) travel_fee_cents!: number;
  @ApiProperty({ example: 'EUR' }) currency!: string;
}
