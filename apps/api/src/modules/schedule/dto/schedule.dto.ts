import { ApiProperty } from '@nestjs/swagger';
import { ONGOING_STEPS, type OngoingStep } from '../ongoing-rules.js';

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

export class OngoingTechnicianDto {
  @ApiProperty() first_name!: string;
  @ApiProperty() last_name!: string;
}

/** Une intervention acceptée et pas encore terminée, avec l’étape où elle en est. */
export class OngoingInterventionDto {
  @ApiProperty({ format: 'uuid' }) service_request_id!: string;
  @ApiProperty({
    enum: ONGOING_STEPS,
    description: 'Étape en cours, calculée par l’API',
  })
  step!: OngoingStep;
  @ApiProperty({
    description:
      'Le restaurateur doit choisir (devis ou créneau) et son rôle le permet',
  })
  action_required!: boolean;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'Arrivée prévue (technicien en route) ; null sinon',
  })
  expected_arrival_at!: string | null;
  @ApiProperty({
    nullable: true,
    type: String,
    format: 'date-time',
    description: 'Fin du délai pour choisir (devis ou créneau) ; null sinon',
  })
  deadline!: string | null;
  @ApiProperty() equipment_name!: string;
  @ApiProperty() establishment_name!: string;
  @ApiProperty({ type: OngoingTechnicianDto })
  technician!: OngoingTechnicianDto;
}

export class OngoingInterventionsDto {
  @ApiProperty({
    type: [OngoingInterventionDto],
    description: 'Décisions attendues d’abord, puis la plus récente',
  })
  items!: OngoingInterventionDto[];
}
