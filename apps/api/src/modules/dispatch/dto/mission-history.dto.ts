import { ApiProperty } from '@nestjs/swagger';

export class MissionHistoryPlaceDto {
  @ApiProperty({ nullable: true, type: String }) name!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    description:
      'Type de lieu (RESTAURANT, COMPANY_CANTEEN, DARK_KITCHEN…), null s’il n’était pas renseigné',
  })
  kind!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line1!: string | null;
  @ApiProperty({ nullable: true, type: String }) address_line2!: string | null;
  @ApiProperty() postal_code!: string;
  @ApiProperty() city!: string;
}

/**
 * Mission terminée du technicien (F16) : résumé de la demande seulement (ni contact, ni consignes d'accès, ni
 * pièces jointes) ; le rapport, le devis, le compte rendu et les messages se lisent par leurs propres routes.
 */
export class MissionHistoryItemDto {
  @ApiProperty({ format: 'uuid', description: 'Affectation' }) id!: string;
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({ format: 'date-time' }) assigned_at!: string;
  @ApiProperty({ format: 'date-time', description: 'Clôture de la demande' })
  completed_at!: string;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Frais de déplacement perçus, en centimes (proposition acceptée)',
  })
  technician_fee_cents!: number | null;
  @ApiProperty({
    enum: ['INTERVENTION', 'REPORT_ONLY'],
    description:
      'INTERVENTION : réparation faite (devis accepté) ; REPORT_ONLY : clôturée avec le seul rapport',
  })
  outcome!: 'INTERVENTION' | 'REPORT_ONLY';
  @ApiProperty() equipment_name!: string;
  @ApiProperty() description!: string;
  @ApiProperty({ type: MissionHistoryPlaceDto }) place!: MissionHistoryPlaceDto;
}

export class PaginatedMissionHistoryDto {
  @ApiProperty({ type: [MissionHistoryItemDto] })
  items!: MissionHistoryItemDto[];
  @ApiProperty() total!: number;
}
