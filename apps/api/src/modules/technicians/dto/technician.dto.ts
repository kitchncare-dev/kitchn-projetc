import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';

/** Structure d'une organisation technicienne (R14) : indépendant seul, ou équipe (société de réparation, CHR). */
export const TECHNICIAN_STRUCTURES = ['INDEPENDENT', 'COMPANY', 'CHR'] as const;
export type TechnicianStructureCode = (typeof TECHNICIAN_STRUCTURES)[number];

export const VERIFICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'IN_REVIEW',
  'CHANGES_REQUESTED',
  'ACCEPTED',
  'REFUSED',
  'SUSPENDED',
] as const;

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const unlessNull = (_o: object, value: unknown) => value !== null;
const queryBoolean = ({ value }: { value: unknown }) =>
  value === 'true' ? true : value === 'false' ? false : value;
const SIRET = /^\d{14}$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Champs toujours facultatifs du dossier (inscription et modification). */
class TechnicianOptionalFieldsDto {
  @ApiPropertyOptional({ maxLength: 200, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  trade_name?: string | null;

  @ApiPropertyOptional({
    maxLength: 50,
    nullable: true,
    type: String,
    example: 'EI',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 50)
  legal_form?: string | null;

  @ApiPropertyOptional({ maxLength: 200, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  address_line2?: string | null;

  @ApiPropertyOptional({
    maxLength: 2000,
    nullable: true,
    type: String,
    description: 'Présentation (expérience, spécialités)',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 2000)
  bio?: string | null;

  @ApiPropertyOptional({
    maxLength: 30,
    nullable: true,
    type: String,
    example: '+33 6 12 34 56 78',
  })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 30)
  phone?: string | null;
}

/**
 * Inscription d'un technicien : indépendant, société de réparation ou service technique d'un CHR (R14). Son
 * entreprise (SIRET obligatoire) et son profil ; une société ou un CHR ajoute ensuite ses techniciens.
 */
export class RegisterIndependentTechnicianDto extends TechnicianOptionalFieldsDto {
  @ApiPropertyOptional({
    enum: TECHNICIAN_STRUCTURES,
    default: 'INDEPENDENT',
    description:
      'INDEPENDENT : seul ; COMPANY : société de réparation avec ses techniciens ; CHR : service technique d’un CHR avec ses techniciens',
  })
  @IsOptional()
  @IsIn(TECHNICIAN_STRUCTURES)
  structure?: TechnicianStructureCode;

  @ApiProperty({ maxLength: 200, example: 'Jean Dupont' })
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  legal_name!: string;

  @ApiProperty({
    example: '73282932000074',
    description: '14 chiffres, clé contrôlée',
  })
  @Matches(SIRET, { message: 'siret doit contenir 14 chiffres' })
  siret!: string;

  @ApiProperty({ maxLength: 200 })
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  address_line1!: string;

  @ApiProperty({ maxLength: 20 })
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  postal_code!: string;

  @ApiProperty({ maxLength: 100 })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  city!: string;
}

/** Modification du dossier (brouillon ou complément demandé) : champs fournis seulement. */
export class UpdateTechnicianProfileDto extends TechnicianOptionalFieldsDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  legal_name?: string;

  @ApiPropertyOptional({
    example: '73282932000074',
    description: '14 chiffres, clé contrôlée',
  })
  @IsOptional()
  @Matches(SIRET, { message: 'siret doit contenir 14 chiffres' })
  siret?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 200)
  address_line1?: string;

  @ApiPropertyOptional({ maxLength: 20 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 20)
  postal_code?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  city?: string;
}

/** Champs texte de l'envoi multipart d'un justificatif (le fichier est dans le champ « file »). */
export class UploadTechnicianDocumentDto {
  @ApiProperty({
    example: 'INSURANCE',
    description: 'Code du type de justificatif',
  })
  @Matches(/^[A-Z][A-Z0-9_]{1,49}$/, { message: 'document_type invalide' })
  document_type!: string;

  @ApiPropertyOptional({
    example: '2027-12-31',
    description: 'Date d’expiration (obligatoire pour certains types)',
  })
  @IsOptional()
  @Matches(DATE, { message: 'expires_on doit être au format AAAA-MM-JJ' })
  expires_on?: string;
}

/** Motif d'une décision (obligatoire pour un complément, un refus, une suspension, une réintégration). */
export class DecisionReasonDto {
  @ApiProperty({ minLength: 3, maxLength: 1000 })
  @Transform(trim)
  @IsString()
  @Length(3, 1000)
  reason!: string;
}

export class OptionalDecisionReasonDto {
  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  reason?: string;
}

export class AdminTechnicianQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: VERIFICATION_STATUSES })
  @IsOptional()
  @IsIn(VERIFICATION_STATUSES)
  status?: (typeof VERIFICATION_STATUSES)[number];

  @ApiPropertyOptional({
    maxLength: 100,
    description: 'Raison sociale, SIRET, nom ou adresse e-mail',
  })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  q?: string;
}

export class UpdateDocumentTypeDto {
  @ApiPropertyOptional({ maxLength: 150 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  label?: string;

  @ApiPropertyOptional({ maxLength: 1000, nullable: true, type: String })
  @IsOptional()
  @ValidateIf(unlessNull)
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  description?: string | null;

  @ApiPropertyOptional({ description: 'Exigé pour soumettre un dossier' })
  @IsOptional()
  @IsBoolean()
  is_required?: boolean;

  @ApiPropertyOptional({ description: 'Date d’expiration à saisir' })
  @IsOptional()
  @IsBoolean()
  requires_expiry?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  is_active?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  position?: number;
}

export class CreateDocumentTypeDto {
  @ApiProperty({
    example: 'GAS_CERTIFICATE',
    description: 'Code stable (majuscules, chiffres, _)',
  })
  @Matches(/^[A-Z][A-Z0-9_]{1,49}$/, { message: 'code invalide' })
  code!: string;

  @ApiProperty({ maxLength: 150 })
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  label!: string;

  @ApiPropertyOptional({ maxLength: 1000 })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @Length(1, 1000)
  description?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  is_required?: boolean;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @IsBoolean()
  requires_expiry?: boolean;

  @ApiPropertyOptional({ minimum: 0, maximum: 1000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1000)
  position?: number;
}

export class DocumentTypesQueryDto {
  @ApiPropertyOptional({ description: 'Inclure les types désactivés' })
  @IsOptional()
  @Transform(queryBoolean)
  @IsBoolean()
  include_inactive?: boolean;
}

// ---------------------------------------------------------------------------
// Sorties
// ---------------------------------------------------------------------------

export class DocumentTypeDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'INSURANCE' }) code!: string;
  @ApiProperty() label!: string;
  @ApiProperty({ nullable: true, type: String }) description!: string | null;
  @ApiProperty() is_required!: boolean;
  @ApiProperty() requires_expiry!: boolean;
  @ApiProperty() is_active!: boolean;
  @ApiProperty() position!: number;
}

export class TechnicianDocumentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'INSURANCE' }) document_type!: string;
  @ApiProperty() document_type_label!: string;
  @ApiProperty() original_name!: string;
  @ApiProperty() mime_type!: string;
  @ApiProperty() size_bytes!: number;
  @ApiProperty({ nullable: true, type: String }) expires_on!: string | null;
  @ApiProperty({ description: 'Date d’expiration dépassée' })
  is_expired!: boolean;
  @ApiProperty({ description: 'Expire dans les 3 semaines (R20)' })
  expires_soon!: boolean;
  @ApiProperty({ enum: ['PENDING', 'ACCEPTED', 'REJECTED'] }) status!: string;
  @ApiProperty({ nullable: true, type: String }) rejection_reason!:
    string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  reviewed_at!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  archived_at!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
  @ApiProperty({ type: [String], example: ['archive'] })
  allowed_actions!: string[];
}

export class TechnicianOrganizationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['INDEPENDENT', 'COMPANY'] })
  technician_structure!: string;
  @ApiProperty() legal_name!: string;
  @ApiProperty({ nullable: true, type: String }) trade_name!: string | null;
  @ApiProperty({ nullable: true, type: String }) siret!: string | null;
  @ApiProperty({ nullable: true, type: String }) legal_form!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line1!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line2!: string | null;
  @ApiProperty({ nullable: true, type: String }) postal_code!: string | null;
  @ApiProperty({ nullable: true, type: String }) city!: string | null;
  @ApiProperty({ enum: ['ACTIVE', 'SUSPENDED'] }) status!: string;
}

export class MissingRequirementDto {
  @ApiProperty({ example: 'documents.INSURANCE' }) field!: string;
  @ApiProperty() message!: string;
}

export class ComplianceDto {
  @ApiProperty({
    enum: [
      'OK',
      'EXPIRING_SOON',
      'GRACE_PERIOD',
      'BLOCKED',
      'MISSING_DOCUMENTS',
    ],
    description:
      'R20 : EXPIRING_SOON (moins de 3 semaines), GRACE_PERIOD (expiré depuis moins de 7 jours, encore actif), BLOCKED (suspension temporaire jusqu’au dépôt d’un justificatif valable), MISSING_DOCUMENTS (justificatif exigé absent)',
  })
  status!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Expiration à venir, ou date du blocage',
  })
  deadline!: string | null;
  @ApiProperty({ type: [String], example: ['INSURANCE'] })
  document_types!: string[];
  @ApiProperty({
    description:
      'Peut recevoir des demandes et intervenir (accepté et non bloqué)',
  })
  can_operate!: boolean;
}

export class TechnicianProfileDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) user_id!: string;
  @ApiProperty({ type: TechnicianOrganizationDto })
  organization!: TechnicianOrganizationDto;
  @ApiProperty({ nullable: true, type: String }) bio!: string | null;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({
    description:
      'Photo de profil déposée (lien : GET /v1/me/technician-profile/photo)',
  })
  has_photo!: boolean;
  @ApiProperty({ enum: VERIFICATION_STATUSES }) verification_status!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  submitted_at!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  decided_at!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Motif de la dernière décision (complément demandé, refus, suspension…)',
  })
  decision_reason!: string | null;
  @ApiProperty({ type: [TechnicianDocumentDto] })
  documents!: TechnicianDocumentDto[];
  @ApiProperty({
    type: [MissingRequirementDto],
    description:
      'Ce qui manque pour soumettre (ou pour rester valide une fois accepté)',
  })
  missing_requirements!: MissingRequirementDto[];
  @ApiProperty({
    type: ComplianceDto,
    description: 'Validité des justificatifs exigés (R20)',
  })
  compliance!: ComplianceDto;
  @ApiProperty({
    type: [String],
    example: ['update', 'upload_document', 'submit'],
  })
  allowed_actions!: string[];
  @ApiProperty({
    description:
      'Technicien d’une équipe (société, CHR) : son dossier est celui de son organisation, tenu par le propriétaire',
  })
  team_member!: boolean;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class TechnicianVerificationDto {
  @ApiProperty({ enum: VERIFICATION_STATUSES }) from_status!: string;
  @ApiProperty({ enum: VERIFICATION_STATUSES }) to_status!: string;
  @ApiProperty({ nullable: true, type: String }) reason!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' })
  actor_user_id!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class TechnicianUserDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() email!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
}

export class AdminTechnicianProfileDto extends TechnicianProfileDto {
  @ApiProperty({ type: TechnicianUserDto }) user!: TechnicianUserDto;
  @ApiProperty({ type: [TechnicianVerificationDto] })
  verifications!: TechnicianVerificationDto[];
}

export class AdminTechnicianSummaryDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ type: TechnicianUserDto }) user!: TechnicianUserDto;
  @ApiProperty() legal_name!: string;
  @ApiProperty({ nullable: true, type: String }) siret!: string | null;
  @ApiProperty({ enum: ['INDEPENDENT', 'COMPANY'] })
  technician_structure!: string;
  @ApiProperty({ enum: VERIFICATION_STATUSES }) verification_status!: string;
  @ApiProperty({
    enum: [
      'OK',
      'EXPIRING_SOON',
      'GRACE_PERIOD',
      'BLOCKED',
      'MISSING_DOCUMENTS',
    ],
  })
  compliance_status!: string;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  submitted_at!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class PaginatedAdminTechniciansDto {
  @ApiProperty({ type: [AdminTechnicianSummaryDto] })
  items!: AdminTechnicianSummaryDto[];
  @ApiProperty() total!: number;
}

export class DownloadLinkDto {
  @ApiProperty() url!: string;
  @ApiProperty({ format: 'date-time' }) expires_at!: string;
}
