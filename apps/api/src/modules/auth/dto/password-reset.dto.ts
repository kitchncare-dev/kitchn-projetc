import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, Length, MaxLength } from 'class-validator';
import {
  IsStrongPassword,
  NormalizeEmail,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from './credentials.js';

export class RequestPasswordResetDto {
  @ApiProperty({ example: 'marie@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class ConfirmPasswordResetDto {
  @ApiProperty({ description: 'Jeton reçu par e-mail' })
  @IsString()
  @Length(20, 200)
  token!: string;

  @ApiProperty({
    minLength: PASSWORD_MIN_LENGTH,
    maxLength: PASSWORD_MAX_LENGTH,
    description: 'Au moins un chiffre, une majuscule et un caractère spécial',
  })
  @IsStrongPassword()
  new_password!: string;
}
