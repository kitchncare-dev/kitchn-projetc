import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, Max, Min } from 'class-validator';

/** Position actuelle du technicien, si l'appareil la partage (les deux ou aucune). */
export class MissionMapQueryDto {
  @ApiPropertyOptional({
    example: 48.7904,
    description:
      'Latitude actuelle ; absente : centre sur le point de départ de la zone',
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ example: 2.4556 })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({
    enum: ['POSITION', 'START'],
    default: 'POSITION',
    description:
      'Où placer la zone : POSITION, autour de la position envoyée (sinon du point de départ) ; START, toujours sur le point de départ',
  })
  @IsOptional()
  @IsIn(['POSITION', 'START'])
  zone?: 'POSITION' | 'START';
}

export const MAP_CENTER_SOURCES = ['POSITION', 'SERVICE_AREA'] as const;
export const MAP_POINT_KINDS = ['OFFER', 'ASSIGNMENT'] as const;

export class MissionMapCenterDto {
  @ApiProperty() latitude!: number;
  @ApiProperty() longitude!: number;
  @ApiProperty({
    enum: MAP_CENTER_SOURCES,
    description:
      'POSITION : position envoyée par l’appareil ; SERVICE_AREA : point de départ de la zone',
  })
  source!: (typeof MAP_CENTER_SOURCES)[number];
}

export class MissionMapPointDto {
  @ApiProperty({
    enum: MAP_POINT_KINDS,
    description:
      'OFFER : proposition en attente ; ASSIGNMENT : mission acceptée en cours',
  })
  kind!: (typeof MAP_POINT_KINDS)[number];

  @ApiProperty({
    format: 'uuid',
    description: 'Proposition (OFFER) ou affectation (ASSIGNMENT)',
  })
  id!: string;

  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty() latitude!: number;
  @ApiProperty() longitude!: number;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Distance à vol d’oiseau depuis le centre (le technicien), en km (0,1 près)',
  })
  distance_km!: number | null;

  @ApiProperty({
    nullable: true,
    type: Boolean,
    description:
      'Dans le rayon de la zone autour de zone_center ; null sans zone_center ou sans rayon',
  })
  in_zone!: boolean | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Montant perçu par le technicien pour le déplacement, en centimes (commission déduite)',
  })
  technician_fee_cents!: number | null;

  @ApiProperty() city!: string;
  @ApiProperty({ description: 'Nom de l’équipement' }) equipment!: string;
  @ApiProperty({ enum: ['URGENT', 'NORMAL', 'SCHEDULED'] }) urgency!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  scheduled_for!: string | null;

  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Mission : statut de la demande (ASSIGNED, IN_PROGRESS…)',
  })
  request_status!: string | null;
}

export class MissionMapDto {
  @ApiProperty({
    type: MissionMapCenterDto,
    nullable: true,
    description:
      'Le technicien : position envoyée, sinon point de départ. Null : ni l’une ni l’autre',
  })
  center!: MissionMapCenterDto | null;

  @ApiProperty({
    type: MissionMapCenterDto,
    nullable: true,
    description:
      'Centre de la zone : position envoyée (zone=POSITION) ou point de départ (zone=START, ou sans position)',
  })
  zone_center!: MissionMapCenterDto | null;

  @ApiProperty({
    type: MissionMapCenterDto,
    nullable: true,
    description:
      'Point de départ de la zone du technicien (domicile ou atelier), s’il est localisé',
  })
  start!: MissionMapCenterDto | null;

  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Rayon de la zone d’intervention, en km, appliqué autour de zone_center',
  })
  radius_km!: number | null;

  @ApiProperty({ type: [MissionMapPointDto] }) points!: MissionMapPointDto[];

  @ApiProperty({
    description:
      'Propositions et missions sans position connue (non placées sur la carte)',
  })
  unlocated_count!: number;
}
