import {
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export const PHONE_PATTERN = /^\+?[0-9 .-]{6,30}$/;

export class UpdateMeDto {
  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  first_name?: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @Length(1, 100)
  last_name?: string;

  @ApiPropertyOptional({ nullable: true, example: '+33 6 12 34 56 78' })
  @ValidateIf((_o, value) => value !== null && value !== undefined)
  @IsString()
  @Matches(PHONE_PATTERN, { message: 'phone doit être un numéro de téléphone' })
  phone?: string | null;
}
