import { ApiProperty } from '@nestjs/swagger';
import type { LegalDocument } from '../../../generated/prisma/client.js';

export class LegalDocumentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ enum: ['TERMS', 'PRIVACY'] }) type!: string;
  @ApiProperty({ example: '0-provisoire' }) version!: string;
  @ApiProperty({ nullable: true, type: String }) url!: string | null;
  @ApiProperty() published_at!: string;

  static from(document: LegalDocument): LegalDocumentDto {
    return {
      id: document.id,
      type: document.type,
      version: document.version,
      url: document.url,
      published_at: document.publishedAt.toISOString(),
    };
  }
}
