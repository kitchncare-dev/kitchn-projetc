import { ApiProperty } from '@nestjs/swagger';
import { IsIn } from 'class-validator';

export const PALETTES = ['cuivre', 'encre', 'inox'] as const;
export type Palette = (typeof PALETTES)[number];

/** Nouvelle apparence du site : crée une nouvelle version. */
export class UpdateAppearanceDto {
  @ApiProperty({ enum: PALETTES, example: 'cuivre' })
  @IsIn(PALETTES)
  palette!: Palette;
}

/** Apparence en vigueur, lisible par tous (aucune donnée personnelle). */
export class PublicAppearanceDto {
  @ApiProperty({ enum: PALETTES, example: 'cuivre' })
  palette!: Palette;
}

export class AppearanceDto extends PublicAppearanceDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() version!: number;
  @ApiProperty({ format: 'uuid', nullable: true, type: String })
  created_by!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}
