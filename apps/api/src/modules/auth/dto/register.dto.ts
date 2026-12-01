import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { PHONE_PATTERN } from '../../users/dto/update-me.dto.js';
import { DeviceDto } from './device.dto.js';

export const PASSWORD_MIN_LENGTH = 12;
export const PASSWORD_MAX_LENGTH = 128;

export class RegisterDto {
  @ApiProperty({ example: 'marie@example.com' })
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
  })
  @IsString()
  @Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH)
  password!: string;

  @ApiProperty({ maxLength: 100 })
  @IsString()
  @Length(1, 100)
  first_name!: string;

  @ApiProperty({ maxLength: 100 })
  @IsString()
  @Length(1, 100)
  last_name!: string;

  @ApiPropertyOptional({ example: '+33 6 12 34 56 78' })
  @IsOptional()
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'phone doit être un numéro de téléphone' })
  phone?: string;

  @ApiProperty({
    type: [String],
    format: 'uuid',
    description:
      'Versions en vigueur des CGU et de la politique de confidentialité acceptées (GET /v1/legal-documents/current)',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  accepted_legal_document_ids!: string[];

  @ApiPropertyOptional({ type: DeviceDto })
  @IsOptional()
  @ValidateNested()
  @Type(() => DeviceDto)
  device?: DeviceDto;
}
