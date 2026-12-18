import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

export class PlatformKpisQueryDto {
  @ApiPropertyOptional({
    example: '2026-12',
    description:
      'Mois (AAAA-MM, heure de Paris) ; par défaut, le mois en cours',
  })
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, {
    message: 'month doit être au format AAAA-MM',
  })
  month?: string;
}

/** Demandes envoyées sur la période (ni brouillon, ni supprimée), par statut actuel. */
export class RequestKpisDto {
  @ApiProperty() submitted!: number;
  @ApiProperty() urgent!: number;
  @ApiProperty({ description: 'Toujours en recherche d’un technicien' })
  searching!: number;
  @ApiProperty({ description: 'Technicien trouvé ou sur place' })
  assigned!: number;
  @ApiProperty() completed!: number;
  @ApiProperty() cancelled!: number;
  @ApiProperty() no_technician!: number;
}

/** Délais médians en minutes (null sans donnée). Arrivée et clôture : hors demandes planifiées. */
export class DelayKpisDto {
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Envoi → premier technicien qui accepte',
  })
  acceptance_minutes!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Acceptation → arrivée validée sur place',
  })
  arrival_minutes!: number | null;
  @ApiProperty({ nullable: true, type: Number, description: 'Envoi → clôture' })
  closure_minutes!: number | null;
}

/** Montants engagés (en centimes), pas encore encaissés : le paiement (F17) n'existe pas. */
export class AmountKpisDto {
  @ApiProperty({
    description: 'Déplacements dus (arrivée validée sur la période)',
  })
  travel_count!: number;
  @ApiProperty() travel_amount_cents!: number;
  @ApiProperty({ description: 'Part des techniciens sur ces déplacements' })
  technician_share_cents!: number;
  @ApiProperty({
    description:
      'Commission de la plateforme (déplacement moins la part du technicien)',
  })
  commission_cents!: number;
  @ApiProperty({ description: 'Devis acceptés ou planifiés sur la période' })
  repairs_count!: number;
  @ApiProperty() repairs_amount_cents!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Montant moyen d’un devis accepté',
  })
  average_repair_cents!: number | null;
  @ApiProperty({ description: 'Déplacements et réparations' })
  total_cents!: number;
}

export class QualityKpisDto {
  @ApiProperty({
    description: 'Devis envoyés sur la période, acceptés ou planifiés',
  })
  quotes_accepted!: number;
  @ApiProperty({
    description: 'Devis envoyés sur la période, refusés ou expirés',
  })
  quotes_declined!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Acceptés / tranchés, de 0 à 1',
  })
  quote_acceptance_rate!: number | null;
  @ApiProperty() reviews_count!: number;
  @ApiProperty({ nullable: true, type: Number, description: 'Sur 5' })
  punctuality_average!: number | null;
  @ApiProperty({ nullable: true, type: Number, description: 'Sur 5' })
  competence_average!: number | null;
  @ApiProperty({
    description: 'Techniciens ayant accepté au moins une demande',
  })
  technicians_active!: number;
  @ApiProperty({ description: 'Dossiers techniciens envoyés' })
  technician_signups!: number;
  @ApiProperty({ description: 'Organisations clientes créées' })
  customer_signups!: number;
}

export class PeriodKpisDto {
  @ApiProperty({ type: RequestKpisDto }) requests!: RequestKpisDto;
  @ApiProperty({ type: DelayKpisDto }) delays!: DelayKpisDto;
  @ApiProperty({ type: AmountKpisDto }) amounts!: AmountKpisDto;
  @ApiProperty({ type: QualityKpisDto }) quality!: QualityKpisDto;
}

/** État au moment de la lecture, indépendant du mois choisi. */
export class NowKpisDto {
  @ApiProperty() technicians_verified!: number;
  @ApiProperty({
    description: 'Selon leurs horaires ou le bouton « en ligne »',
  })
  technicians_online!: number;
  @ApiProperty({ description: 'Envoyés ou en cours d’instruction' })
  dossiers_to_review!: number;
  @ApiProperty({ description: 'Demandes en recherche d’un technicien' })
  requests_searching!: number;
}

export class PlatformKpisDto {
  @ApiProperty({ example: '2026-12' }) month!: string;
  @ApiProperty({ example: '2026-11' }) previous_month!: string;
  @ApiProperty({ type: PeriodKpisDto }) current!: PeriodKpisDto;
  @ApiProperty({
    type: PeriodKpisDto,
    description: 'Mois précédent, pour comparer',
  })
  previous!: PeriodKpisDto;
  @ApiProperty({ type: NowKpisDto }) now!: NowKpisDto;
}
