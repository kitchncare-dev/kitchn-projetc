import { ApiProperty } from '@nestjs/swagger';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

/** Nouveaux paramètres de la diffusion : toutes les valeurs. Crée une nouvelle version. */
export class UpdateDispatchSettingsDto {
  @ApiProperty({ example: 10, description: 'Rayon de la zone A, en km' })
  @IsInt()
  @Min(1)
  @Max(199)
  zone_a_km!: number;

  @ApiProperty({
    example: 25,
    description: 'Rayon de la zone B, en km (au-delà : zone C)',
  })
  @IsInt()
  @Min(2)
  @Max(200)
  zone_b_km!: number;

  @ApiProperty({ example: 10, description: 'Durée d’une vague urgente (min)' })
  @IsInt()
  @Min(1)
  @Max(1440)
  urgent_wave_minutes!: number;

  @ApiProperty({ example: 40, description: 'Durée d’une vague normale (min)' })
  @IsInt()
  @Min(1)
  @Max(1440)
  normal_wave_minutes!: number;

  @ApiProperty({
    example: 360,
    description: 'Durée d’une vague planifiée (min)',
  })
  @IsInt()
  @Min(1)
  @Max(10080)
  scheduled_wave_minutes!: number;

  @ApiProperty({
    example: 24,
    description:
      'Demande planifiée : la recherche vise à finir ce nombre d’heures avant le créneau',
  })
  @IsInt()
  @Min(0)
  @Max(168)
  scheduled_cutoff_hours!: number;

  @ApiProperty({
    example: 15,
    description:
      'Hausse proposée pour relancer une urgente sans technicien (en %)',
  })
  @IsInt()
  @Min(1)
  @Max(100)
  price_increase_percent!: number;

  @ApiProperty({
    example: 200,
    description:
      'Arrivée sur place (R05) : distance maximale à l’établissement, en mètres',
  })
  @IsInt()
  @Min(50)
  @Max(2000)
  arrival_radius_m!: number;

  @ApiProperty({
    example: 10,
    description:
      'Arrivée sur place (R05) : durée de présence dans ce rayon, en minutes',
  })
  @IsInt()
  @Min(1)
  @Max(120)
  arrival_minutes!: number;

  @ApiProperty({
    example: 0,
    required: false,
    description:
      'Commission de la plateforme sur les frais de déplacement, en % (0 à 100) : le technicien voit les frais moins cette commission. Absente : valeur actuelle conservée',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  travel_fee_commission_percent?: number;

  @ApiProperty({
    example: 40,
    required: false,
    description:
      'R24 : vitesse moyenne pour estimer le trajet du technicien (km/h). Absente : valeur actuelle conservée',
  })
  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(130)
  travel_speed_kmh?: number;

  @ApiProperty({
    example: 130,
    required: false,
    description:
      'R24 : détour appliqué à la distance à vol d’oiseau (%, 100 à 300). Absente : valeur actuelle conservée',
  })
  @IsOptional()
  @IsInt()
  @Min(100)
  @Max(300)
  travel_detour_percent?: number;

  @ApiProperty({
    example: 15,
    required: false,
    description:
      'R24 : marge minimale ajoutée au trajet estimé (min). Absente : valeur actuelle conservée',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(240)
  arrival_margin_minutes?: number;

  @ApiProperty({
    example: 50,
    required: false,
    description:
      'R24 : marge en % du trajet estimé (la plus grande des deux marges s’applique). Absente : valeur actuelle conservée',
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(300)
  arrival_margin_percent?: number;

  @ApiProperty({
    example: 10,
    required: false,
    description:
      'R24 : délai pour répondre « toujours en route » avant le désistement (min). Absente : valeur actuelle conservée',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  late_reply_minutes?: number;
}

export class DispatchSettingsDto extends UpdateDispatchSettingsDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  created_by!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}
