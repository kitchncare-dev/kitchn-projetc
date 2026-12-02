import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Length } from 'class-validator';

export const DOCUMENT_KINDS = [
  'PHOTO',
  'SERIAL_PLATE',
  'WARRANTY',
  'INVOICE',
  'MANUAL',
  'OTHER',
] as const;

/** Champs texte de l'envoi multipart (le fichier est dans le champ « file »). */
export class UploadEquipmentDocumentDto {
  @ApiProperty({
    enum: DOCUMENT_KINDS,
    description:
      'PHOTO, SERIAL_PLATE (photo de la plaque / du n° de série), WARRANTY, INVOICE, MANUAL, OTHER',
  })
  @IsIn(DOCUMENT_KINDS)
  kind!: (typeof DOCUMENT_KINDS)[number];

  @ApiPropertyOptional({ maxLength: 150, example: 'Garantie constructeur' })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 150)
  title?: string;
}

export class EquipmentDocumentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) equipment_id!: string;
  @ApiProperty({ enum: DOCUMENT_KINDS }) kind!: string;
  @ApiProperty({ nullable: true, type: String }) title!: string | null;
  @ApiProperty({ example: 'garantie.pdf' }) original_name!: string;
  @ApiProperty({ example: 'application/pdf' }) mime_type!: string;
  @ApiProperty() size_bytes!: number;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  archived_at!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;
}

export class DownloadLinkDto {
  @ApiProperty({
    description:
      'Lien temporaire de lecture (5 minutes), à ouvrir côté serveur ou dans le navigateur',
  })
  url!: string;
  @ApiProperty({ format: 'date-time' }) expires_at!: string;
}
