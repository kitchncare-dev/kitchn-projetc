import { ApiProperty } from '@nestjs/swagger';

/**
 * Prix final d'une demande clôturée (F16), montants en centimes TTC : le déplacement, plus le devis s'il a été
 * accepté et réalisé (version figée au démarrage de l'intervention).
 */
export class FinalPriceDto {
  @ApiProperty({ description: 'Frais de déplacement' })
  travel_fee_cents!: number;
  @ApiProperty({
    nullable: true,
    type: Number,
    description:
      'Total TTC du devis réalisé ; null si clôturée sans devis accepté',
  })
  quote_total_cents!: number | null;
  @ApiProperty({
    nullable: true,
    type: Number,
    description: 'Devis : total HT',
  })
  quote_subtotal_cents!: number | null;
  @ApiProperty({ nullable: true, type: Number, description: 'Devis : TVA' })
  quote_vat_cents!: number | null;
  @ApiProperty({ description: 'Prix final : déplacement + devis réalisé' })
  total_cents!: number;
  @ApiProperty({ example: 'EUR' }) currency!: string;
}
