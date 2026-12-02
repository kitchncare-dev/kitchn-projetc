import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Length, Matches } from 'class-validator';

export class MfaStatusDto {
  @ApiProperty({ description: 'Second facteur activé sur le compte' })
  enabled!: boolean;
  @ApiProperty({
    description: 'Secret généré, en attente du premier code pour activer',
  })
  pending!: boolean;
  @ApiProperty({
    description: 'Second facteur validé pour la session en cours',
  })
  session_verified!: boolean;
  @ApiProperty({
    description:
      'Exigé pour ce compte (rôle plateforme) : les routes d’administration le demandent',
  })
  required!: boolean;
}

export class MfaSetupDto {
  @ApiProperty({
    description:
      'Secret TOTP en base32, à saisir dans l’application si le QR code ne peut pas être lu. Affiché une seule fois.',
  })
  secret!: string;
  @ApiProperty({
    example: 'otpauth://totp/Kitchn:marie@example.com?secret=…',
    description: 'Adresse à afficher en QR code',
  })
  otpauth_url!: string;
}

export class MfaCodeDto {
  @ApiProperty({ example: '123456', description: 'Code à 6 chiffres' })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.replace(/\s/g, '') : value,
  )
  @IsString()
  @Matches(/^\d{6}$/, { message: 'code doit contenir 6 chiffres' })
  code!: string;
}

export class MfaVerifyResultDto {
  @ApiProperty() enabled!: boolean;
  @ApiProperty() session_verified!: boolean;
  @ApiProperty({
    nullable: true,
    type: String,
    example: 'ABCD-EFGH-JKMN-PQRS-TVWX-YZ23',
    description:
      'Phrase de secours, renvoyée UNE SEULE FOIS à l’activation (null ensuite) : à conserver hors ligne',
  })
  recovery_phrase!: string | null;
}

export class MfaRecoverDto {
  @ApiProperty({ example: 'ABCD-EFGH-JKMN-PQRS-TVWX-YZ23' })
  @IsString()
  @Length(20, 60)
  recovery_phrase!: string;
}
