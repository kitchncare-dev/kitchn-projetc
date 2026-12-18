import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';
import type { ContactMessage } from '../../../generated/prisma/client.js';
import { NormalizeEmail } from '../../auth/dto/credentials.js';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** Corps de POST /v1/contact-messages (page publique « Nous contacter »). */
export class CreateContactMessageDto {
  @ApiProperty({ minLength: 1, maxLength: 120, example: 'Marie Durand' })
  @Transform(trim)
  @IsString()
  @Length(1, 120)
  name!: string;

  @ApiProperty({ maxLength: 254, example: 'marie@example.com' })
  @NormalizeEmail()
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({ minLength: 1, maxLength: 150, example: 'Devenir technicien' })
  @Transform(trim)
  @IsString()
  @Length(1, 150)
  subject!: string;

  @ApiProperty({ minLength: 10, maxLength: 5000 })
  @Transform(trim)
  @IsString()
  @Length(10, 5000)
  @Matches(/\S/, { message: 'message ne doit pas être vide' })
  message!: string;
}

export const CONTACT_MESSAGE_STATUSES = ['OPEN', 'HANDLED'] as const;
export type ContactMessageStatus = (typeof CONTACT_MESSAGE_STATUSES)[number];

/** Filtres de GET /v1/admin/contact-messages. */
export class ContactMessageQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    enum: CONTACT_MESSAGE_STATUSES,
    description: 'OPEN : à traiter ; HANDLED : traités. Sans filtre : tous.',
  })
  @IsOptional()
  @IsIn(CONTACT_MESSAGE_STATUSES)
  status?: ContactMessageStatus;
}

/** Message de contact vu par l'administration. */
export class ContactMessageDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() email!: string;
  @ApiProperty() subject!: string;
  @ApiProperty() message!: string;
  @ApiProperty({ enum: CONTACT_MESSAGE_STATUSES })
  status!: ContactMessageStatus;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  handled_at!: string | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' })
  handled_by_id!: string | null;
  @ApiProperty({ format: 'date-time' }) created_at!: string;

  static from(row: ContactMessage): ContactMessageDto {
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      subject: row.subject,
      message: row.message,
      status: row.handledAt ? 'HANDLED' : 'OPEN',
      handled_at: row.handledAt?.toISOString() ?? null,
      handled_by_id: row.handledById,
      created_at: row.createdAt.toISOString(),
    };
  }
}

export class PaginatedContactMessagesDto {
  @ApiProperty({ type: [ContactMessageDto] }) items!: ContactMessageDto[];
  @ApiProperty() total!: number;
  @ApiProperty({
    description: 'Nombre de messages à traiter (tous filtres confondus)',
  })
  open_count!: number;
}
