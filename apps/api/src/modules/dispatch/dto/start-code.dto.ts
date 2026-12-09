import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, Matches } from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Code de démarrage vu par le restaurateur. */
export class StartCodeDto {
  @ApiProperty({
    example: '4821',
    description: 'Code à 4 chiffres à donner au technicien',
  })
  code!: string;
  @ApiProperty({
    description: 'Bloqué après 5 erreurs de saisie : créer un nouveau code',
  })
  locked!: boolean;
  @ApiProperty({
    enum: ['ARRIVAL', 'SCHEDULED_START'],
    description:
      'Sert à valider l’arrivée du technicien, ou à démarrer l’intervention planifiée',
  })
  purpose!: string;
  @ApiProperty({
    example: 10,
    description:
      'Minutes de présence sur place qui remplacent le code (réglage de la plateforme)',
  })
  presence_minutes!: number;
  @ApiProperty({ type: [String], example: ['renew'] })
  allowed_actions!: string[];
}

export class StartCodeViewDto {
  @ApiProperty({
    type: StartCodeDto,
    nullable: true,
    description:
      'Null quand aucun code n’est utile : pas de technicien, arrivée validée sans intervention planifiée, intervention démarrée',
  })
  start_code!: StartCodeDto | null;
}

/** Code saisi par le technicien. */
export class StartCodeInputDto {
  @ApiProperty({
    example: '4821',
    description:
      'Code à 4 chiffres donné par le restaurateur (5 erreurs bloquent le code)',
  })
  @Transform(trim)
  @IsString()
  @Matches(/^[0-9]{4}$/, { message: 'code doit contenir 4 chiffres' })
  code!: string;
}
