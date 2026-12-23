import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { VERIFICATION_STATUSES } from './technician.dto.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Technicien ajouté par sa société ou son CHR (R14) : son compte est créé avec un mot de passe provisoire. */
export class CreateTeamTechnicianDto {
  @ApiProperty({ maxLength: 100, example: 'Karim' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  first_name!: string;

  @ApiProperty({ maxLength: 100, example: 'Benali' })
  @Transform(trim)
  @IsString()
  @Length(1, 100)
  last_name!: string;

  @ApiProperty({ example: 'karim@example.com' })
  @Transform(trim)
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiPropertyOptional({ maxLength: 30, nullable: true, type: String })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(30)
  phone?: string | null;
}

/** Un technicien de l'équipe, vu par celui qui la gère. */
export class TeamTechnicianDto {
  @ApiProperty({ format: 'uuid' }) technician_profile_id!: string;
  @ApiProperty({ format: 'uuid' }) user_id!: string;
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
  @ApiProperty() email!: string;
  @ApiProperty({ nullable: true, type: String }) phone!: string | null;
  @ApiProperty({
    description:
      'Propriétaire (tient le dossier de l’organisation) ou technicien ajouté par l’équipe',
    enum: ['OWNER', 'MEMBER'],
  })
  role!: 'OWNER' | 'MEMBER';
  @ApiProperty({ enum: VERIFICATION_STATUSES }) verification_status!: string;
  @ApiProperty({
    description:
      'Mot de passe encore provisoire : le technicien ne s’est pas encore connecté pour le changer',
  })
  provisional_account!: boolean;
  @ApiProperty({ description: 'En ligne maintenant (reçoit les demandes)' })
  online!: boolean;
  @ApiProperty() is_available!: boolean;
  @ApiProperty({ description: 'Missions en cours' }) active_missions!: number;
  @ApiProperty({
    type: [String],
    example: ['reset_password', 'remove'],
    description:
      'reset_password : seulement tant que le mot de passe est provisoire ; remove : sans mission en cours',
  })
  allowed_actions!: string[];
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class TeamTechniciansDto {
  @ApiProperty({ type: [TeamTechnicianDto] }) items!: TeamTechnicianDto[];
}

/** Réponse à la création (ou au renouvellement) : le mot de passe provisoire n'est montré qu'une fois. */
export class TeamTechnicianCredentialsDto {
  @ApiProperty({ type: TeamTechnicianDto }) technician!: TeamTechnicianDto;
  @ApiProperty({
    description:
      'Mot de passe provisoire, à transmettre au technicien : il n’est plus jamais affiché ni stocké en clair',
  })
  temporary_password!: string;
}
