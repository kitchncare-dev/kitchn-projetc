import { ApiProperty } from '@nestjs/swagger';
import { PlateDetailDto } from '../dto/equipment.dto.js';

/** Champs proposés d'après une plaque (F32) ; null : non lu. Rien n'est enregistré. */
export class PlateReadingDto {
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  brand_id!: string | null;
  @ApiProperty({ nullable: true, type: String })
  brand_name!: string | null;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  equipment_type_id!: string | null;
  @ApiProperty({ nullable: true, type: String })
  equipment_type_name!: string | null;
  @ApiProperty({ nullable: true, type: String })
  model!: string | null;
  @ApiProperty({ nullable: true, type: String })
  serial_number!: string | null;
  @ApiProperty({ nullable: true, type: Number, example: 7.5 })
  power_kw!: number | null;
  @ApiProperty({
    type: [PlateDetailDto],
    description:
      'Autres informations lues, à renvoyer telles quelles dans plate_details si la personne les garde',
  })
  plate_details!: PlateDetailDto[];
}
