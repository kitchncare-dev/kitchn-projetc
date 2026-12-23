import { ApiProperty, ApiPropertyOptional, PickType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
} from 'class-validator';
import { MAX_SYNC_ITEMS } from '../sync/sync-rows.js';
import {
  CreateSparePartDto,
  SPARE_PART_CONDITIONS,
  type SparePartConditionCode,
} from './spare-part.dto.js';

/** « true » / « 1 » en paramètre de requête → vrai. */
const queryBoolean = ({ value }: { value: unknown }) =>
  value === true || value === 'true' || value === '1';

/** Valeurs données aux pièces créées par un import (R28) : le fichier d'un logiciel de stock ne les contient pas. */
export class SparePartImportSettingsDto extends PickType(CreateSparePartDto, [
  'address_line1',
  'postal_code',
  'city',
  'contact_name',
  'contact_phone',
] as const) {
  @ApiProperty({
    enum: SPARE_PART_CONDITIONS,
    description: 'État des pièces créées quand le fichier ne le précise pas',
  })
  @IsIn(SPARE_PART_CONDITIONS)
  default_condition!: SparePartConditionCode;
}

export class SparePartSyncTokenInfoDto {
  @ApiProperty({
    description: 'Quatre derniers caractères, pour reconnaître le jeton',
  })
  hint!: string;
  @ApiProperty() created_at!: string;
  @ApiProperty({ nullable: true, type: String }) last_used_at!: string | null;
}

export class SparePartImportSettingsOutDto extends SparePartImportSettingsDto {
  @ApiProperty({
    description:
      'Adresse localisée : les pièces importées sont triées par distance',
  })
  located!: boolean;
}

/** Import et synchronisation des pièces d'un service technique de CHR. */
export class SparePartIntegrationDto {
  @ApiProperty({ nullable: true, type: SparePartImportSettingsOutDto })
  settings!: SparePartImportSettingsOutDto | null;
  @ApiProperty({ nullable: true, type: SparePartSyncTokenInfoDto })
  token!: SparePartSyncTokenInfoDto | null;
  @ApiProperty({
    example: MAX_SYNC_ITEMS,
    description: 'Pièces au plus par appel de la route de synchronisation',
  })
  max_items_per_call!: number;
}

/** Jeton de synchronisation, montré une seule fois. */
export class SparePartSyncTokenDto extends SparePartSyncTokenInfoDto {
  @ApiProperty({
    description:
      'À copier maintenant : il ne sera plus jamais affiché (seule son empreinte est conservée)',
  })
  token!: string;
}

export class ImportSparePartsQueryDto {
  @ApiPropertyOptional({
    description: 'Aperçu sans rien enregistrer',
    default: false,
  })
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  dry_run?: boolean;
}

/** Pièce envoyée par le logiciel de stock (documentation ; chaque pièce est contrôlée une à une). */
export class SyncSparePartItemDto {
  @ApiProperty({
    maxLength: 100,
    description: 'Référence de la pièce dans votre logiciel, unique',
  })
  external_ref!: string;
  @ApiPropertyOptional({
    maxLength: 200,
    description: 'Obligatoire pour une nouvelle pièce',
  })
  name?: string;
  @ApiPropertyOptional({
    maxLength: 100,
    nullable: true,
    type: String,
    description: 'Référence du fabricant',
  })
  reference?: string | null;
  @ApiPropertyOptional({ maxLength: 100, nullable: true, type: String })
  brand?: string | null;
  @ApiPropertyOptional({ enum: SPARE_PART_CONDITIONS })
  condition?: SparePartConditionCode;
  @ApiProperty({
    minimum: 0,
    maximum: 100000,
    description: '0 : épuisée, la pièce n’est plus visible',
  })
  quantity!: number;
  @ApiPropertyOptional({
    minimum: 0,
    nullable: true,
    type: Number,
    description: 'Prix indicatif en centimes',
  })
  price_cents?: number | null;
  @ApiPropertyOptional({ maxLength: 2000, nullable: true, type: String })
  description?: string | null;
}

export class SyncSparePartsDto {
  @ApiProperty({
    type: [SyncSparePartItemDto],
    description:
      'Pièces à créer ou mettre à jour (quantité et prix seulement pour une pièce déjà présente). Une pièce absente ' +
      'n’est jamais retirée.',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_SYNC_ITEMS)
  items!: unknown[];

  @ApiPropertyOptional({
    default: false,
    description: 'Aperçu sans rien enregistrer',
  })
  @IsOptional()
  @IsBoolean()
  dry_run?: boolean;
}

export const IMPORT_ACTIONS = ['create', 'update', 'ignore'] as const;

export class SparePartImportErrorDto {
  @ApiProperty({
    description:
      'Ligne du fichier (en-tête = 1) ou rang dans la liste envoyée (à partir de 1)',
  })
  line!: number;
  @ApiProperty({ nullable: true, type: String }) external_ref!: string | null;
  @ApiProperty() message!: string;
}

export class SparePartImportChangeDto {
  @ApiProperty() line!: number;
  @ApiProperty() external_ref!: string;
  @ApiProperty() name!: string;
  @ApiProperty({
    enum: IMPORT_ACTIONS,
    description:
      'create : nouvelle pièce ; update : quantité ou prix changé ; ignore : pièce retirée à la main',
  })
  action!: (typeof IMPORT_ACTIONS)[number];
  @ApiProperty() quantity!: number;
}

export class SparePartImportReportDto {
  @ApiProperty() dry_run!: boolean;
  @ApiProperty() created!: number;
  @ApiProperty() updated!: number;
  @ApiProperty() unchanged!: number;
  @ApiProperty({
    description: 'Pièces retirées à la main, laissées telles quelles',
  })
  ignored!: number;
  @ApiProperty({ description: 'Lignes refusées (voir errors)' })
  rejected!: number;
  @ApiProperty({ type: [SparePartImportErrorDto], description: '200 au plus' })
  errors!: SparePartImportErrorDto[];
  @ApiProperty({
    type: [SparePartImportChangeDto],
    description: 'Changements, 200 au plus',
  })
  changes!: SparePartImportChangeDto[];
}
