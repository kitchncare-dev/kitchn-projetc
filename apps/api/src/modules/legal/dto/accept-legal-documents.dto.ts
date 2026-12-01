import { ApiProperty } from '@nestjs/swagger';
import { ArrayMaxSize, ArrayNotEmpty, IsArray, IsUUID } from 'class-validator';

export class AcceptLegalDocumentsDto {
  @ApiProperty({
    type: [String],
    format: 'uuid',
    description: 'Identifiants des versions acceptées',
  })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(10)
  @IsUUID('all', { each: true })
  legal_document_ids!: string[];
}
