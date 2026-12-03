import { ApiProperty } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';

export class ConfirmEmailVerificationDto {
  @ApiProperty({ description: 'Jeton reçu par e-mail' })
  @IsString()
  @Length(20, 200)
  token!: string;
}
