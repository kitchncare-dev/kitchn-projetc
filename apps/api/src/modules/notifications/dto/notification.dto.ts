import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional } from 'class-validator';
import { PaginationQueryDto } from '../../../core/pagination/pagination.js';

export class NotificationsQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({
    description: 'Seulement les non lues',
    default: false,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  unread_only?: boolean;
}

/** Suppression en masse : toutes, ou seulement les lues. */
export class DeleteNotificationsQueryDto {
  @ApiPropertyOptional({
    description: 'Seulement les notifications déjà lues',
    default: false,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value,
  )
  @IsBoolean()
  read_only?: boolean;
}

export class NotificationDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ example: 'technician_document.expiring_soon' }) type!: string;
  @ApiProperty() title!: string;
  @ApiProperty() body!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    description: 'Chemin du front où agir',
  })
  link!: string | null;
  @ApiProperty({
    nullable: true,
    type: Object,
    description: 'Données utiles à l’affichage (dates, codes)',
  })
  data!: Record<string, unknown> | null;
  @ApiProperty({ nullable: true, type: String }) read_at!: string | null;
  @ApiProperty() created_at!: string;
}

export class PaginatedNotificationsDto {
  @ApiProperty({ type: [NotificationDto] }) items!: NotificationDto[];
  @ApiProperty() total!: number;
  @ApiProperty({ description: 'Nombre total de notifications non lues' })
  unread_count!: number;
}

export class UnreadCountDto {
  @ApiProperty() unread_count!: number;
}
