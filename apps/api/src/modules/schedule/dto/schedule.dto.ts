import { ApiProperty } from '@nestjs/swagger';

export const SCHEDULE_KINDS = ['INTERVENTION', 'REPAIR'] as const;

/** Un rendez-vous à venir : demande planifiée (date souhaitée) ou réparation au créneau choisi sur un devis. */
export class ScheduleItemDto {
  @ApiProperty({
    enum: SCHEDULE_KINDS,
    description:
      'INTERVENTION : demande planifiée (date souhaitée par le restaurateur) ; REPAIR : réparation au créneau choisi sur le devis',
  })
  kind!: (typeof SCHEDULE_KINDS)[number];
  @ApiProperty({ format: 'date-time' }) starts_at!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description:
      'Fin du créneau (réparation) ; null pour une demande planifiée',
  })
  ends_at!: string | null;
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'uuid',
    description: 'Affectation (null tant qu’aucun technicien n’a accepté)',
  })
  assignment_id!: string | null;
  @ApiProperty() equipment_name!: string;
  @ApiProperty() establishment_name!: string;
  @ApiProperty() city!: string;
}

export class ScheduleDto {
  @ApiProperty({
    type: [ScheduleItemDto],
    description: 'Rendez-vous à venir, du plus proche au plus lointain',
  })
  items!: ScheduleItemDto[];
}
