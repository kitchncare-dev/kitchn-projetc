import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsInt,
  IsISO8601,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import { MAX_WEEKLY_SLOTS } from '../weekly-hours.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const unlessNull = (_o: object, value: unknown) => value !== null;
const DEPARTMENT = /^(0[1-9]|1[0-9]|2[1-9AB]|[3-8][0-9]|9[0-5])$/;
const POSTAL_CODE = /^\d{5}$/;

/** Rayon d'intervention autour de l'adresse de départ, en kilomètres. */
export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 200;

// ------------------------------------------------------------------ entrées

export class ReplaceSkillsDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Catégories du catalogue maîtrisées : une catégorie couvre ses sous-catégories et leurs types (Chaud, Froid, ou plus précis)',
  })
  @IsArray()
  @ArrayMaxSize(100)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  category_ids!: string[];

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Types d’équipement maîtrisés en dehors des catégories cochées',
  })
  @IsArray()
  @ArrayMaxSize(200)
  @ArrayUnique()
  @IsUUID('all', { each: true })
  equipment_type_ids!: string[];
}

export class SetServiceAreaDto {
  @ApiProperty({ maxLength: 200, example: '4 rue des Artisans' })
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  address_line1!: string;

  @ApiPropertyOptional({ maxLength: 200, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  address_line2?: string | null;

  @ApiProperty({ example: '69007', description: 'Code postal de métropole' })
  @Transform(trim)
  @Matches(POSTAL_CODE, { message: 'postal_code : 5 chiffres' })
  postal_code!: string;

  @ApiProperty({ maxLength: 100, example: 'Lyon' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  city!: string;

  @ApiProperty({
    minimum: MIN_RADIUS_KM,
    maximum: MAX_RADIUS_KM,
    example: 30,
    description: 'Rayon d’intervention autour de l’adresse de départ (km)',
  })
  @IsInt()
  @Min(MIN_RADIUS_KM)
  @Max(MAX_RADIUS_KM)
  radius_km!: number;

  @ApiPropertyOptional({
    type: [String],
    example: ['69', '01'],
    description:
      'Départements couverts en entier, en plus du rayon (métropole : 01 à 95, 2A, 2B)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(96)
  @ArrayUnique()
  @Matches(DEPARTMENT, {
    each: true,
    message: 'department_codes : départements de métropole (01 à 95, 2A, 2B)',
  })
  department_codes?: string[];
}

export class WeeklySlotDto {
  @ApiProperty({
    minimum: 1,
    maximum: 7,
    description: 'Lundi = 1 … dimanche = 7',
  })
  @IsInt()
  weekday!: number;

  @ApiProperty({ example: '08:00', description: 'Heure de Paris, HH:MM' })
  @IsString()
  start!: string;

  @ApiProperty({
    example: '18:00',
    description: 'Heure de Paris, HH:MM (24:00 accepté)',
  })
  @IsString()
  end!: string;
}

export class SetAvailabilityDto {
  @ApiProperty({
    description:
      'Disponible pour recevoir des demandes (interrupteur général ; sans effet tant que le dossier n’est pas accepté)',
  })
  @IsBoolean()
  is_available!: boolean;

  @ApiProperty({
    type: [WeeklySlotDto],
    description:
      'Horaires habituels ; liste vide = pas d’horaires fixes (disponible à toute heure quand is_available)',
  })
  @IsArray()
  @ArrayMaxSize(MAX_WEEKLY_SLOTS)
  @ValidateNested({ each: true })
  @Type(() => WeeklySlotDto)
  weekly_hours!: WeeklySlotDto[];
}

export class CreateTimeOffDto {
  @ApiProperty({ example: '2027-08-01T00:00:00+02:00' })
  @IsISO8601({ strict: true })
  starts_at!: string;

  @ApiProperty({ example: '2027-08-16T00:00:00+02:00' })
  @IsISO8601({ strict: true })
  ends_at!: string;

  @ApiPropertyOptional({
    maxLength: 200,
    nullable: true,
    type: String,
    example: 'Congés',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  reason?: string | null;
}

export class TimeOffQueryDto {
  @ApiPropertyOptional({
    description: 'Inclure les absences passées et annulées',
    default: false,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  include_past?: boolean;
}

// ------------------------------------------------------------------ sorties

export class SkillCategoryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ enum: ['HOT', 'COLD'] }) thermal_class!: string;
  @ApiProperty() is_active!: boolean;
}

export class SkillEquipmentTypeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty({ format: 'uuid' }) category_id!: string;
  @ApiProperty() is_active!: boolean;
}

export class TechnicianSkillsDto {
  @ApiProperty({ type: [SkillCategoryDto] }) categories!: SkillCategoryDto[];
  @ApiProperty({ type: [SkillEquipmentTypeDto] })
  equipment_types!: SkillEquipmentTypeDto[];
}

export class GeoPointDto {
  @ApiProperty() latitude!: number;
  @ApiProperty() longitude!: number;
}

export class ServiceAreaDto {
  @ApiProperty() address_line1!: string;
  @ApiProperty({ nullable: true, type: String }) address_line2!: string | null;
  @ApiProperty() postal_code!: string;
  @ApiProperty() city!: string;
  @ApiProperty() country_code!: string;
  @ApiProperty({ description: 'Département de l’adresse de départ' })
  department_code!: string;
  @ApiProperty({ type: GeoPointDto }) location!: GeoPointDto;
  @ApiProperty() radius_km!: number;
  @ApiProperty({ type: [String] }) department_codes!: string[];
  @ApiProperty() geocoded_at!: string;
}

export class AvailabilityDto {
  @ApiProperty() is_available!: boolean;
  @ApiProperty({ type: [WeeklySlotDto] }) weekly_hours!: WeeklySlotDto[];
  @ApiProperty({ example: 'Europe/Paris' }) time_zone!: string;
}

export class TimeOffDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() starts_at!: string;
  @ApiProperty() ends_at!: string;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ nullable: true, type: String }) cancelled_at!: string | null;
  @ApiProperty() created_at!: string;
}

export class CoverageReadinessDto {
  @ApiProperty({
    description: 'Dossier accepté et justificatifs exigés valables (R20)',
  })
  can_operate!: boolean;
  @ApiProperty() has_skills!: boolean;
  @ApiProperty() has_service_area!: boolean;
  @ApiProperty() is_available!: boolean;
  @ApiProperty({
    description:
      'Toutes les conditions réunies : le technicien peut recevoir des demandes (F14)',
  })
  receives_requests!: boolean;
}

export class TechnicianCoverageDto {
  @ApiProperty({ format: 'uuid' }) technician_profile_id!: string;
  @ApiProperty({ type: TechnicianSkillsDto }) skills!: TechnicianSkillsDto;
  @ApiProperty({ type: ServiceAreaDto, nullable: true })
  service_area!: ServiceAreaDto | null;
  @ApiProperty({ type: AvailabilityDto }) availability!: AvailabilityDto;
  @ApiProperty({
    type: [TimeOffDto],
    description: 'Absences en cours et à venir',
  })
  upcoming_time_off!: TimeOffDto[];
  @ApiProperty({ type: CoverageReadinessDto }) readiness!: CoverageReadinessDto;
  @ApiProperty({ type: [String], example: ['update'] })
  allowed_actions!: string[];
}

/** Statut en ligne du technicien (F14). */
export class SetOnlineStatusDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  online!: boolean;
}

export class OnlineStatusDto {
  @ApiProperty({
    description:
      'En ligne maintenant : pendant ses horaires déclarés (sauf pause), ou hors horaires après le bouton (30 min, prolongées par son activité)',
  })
  online!: boolean;
  @ApiProperty({
    enum: ['HOURS', 'BUTTON'],
    nullable: true,
    description: 'Origine : horaires déclarés, ou bouton (hors horaires)',
  })
  source!: 'HOURS' | 'BUTTON' | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Fin prévue de l’état en ligne (fin de la plage horaire, ou fin des 30 min)',
  })
  until!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'En pause pendant ses horaires jusqu’à cette heure (fin de la plage en cours)',
  })
  paused_until!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  changed_at!: string | null;
}
