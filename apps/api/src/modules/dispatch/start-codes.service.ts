import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import { DispatchSettingsService } from './dispatch-settings.service.js';
import type { StartCodeDto, StartCodeViewDto } from './dto/start-code.dto.js';

/** Longueur du code de démarrage donné par le restaurateur (décision du propriétaire, 2026-12-09). */
export const START_CODE_LENGTH = 4;
/** Erreurs de saisie avant blocage (le restaurateur crée alors un nouveau code). */
export const START_CODE_MAX_ATTEMPTS = 5;

/** Code tiré au hasard (générateur cryptographique). */
export const newStartCode = (): string =>
  randomInt(0, 10 ** START_CODE_LENGTH)
    .toString()
    .padStart(START_CODE_LENGTH, '0');

/** Résultat de la vérification (fonction app.check_assignment_start_code). */
export type StartCodeCheck = 'ok' | 'invalid' | 'locked' | 'missing';

/** À quoi sert le code en ce moment : valider l'arrivée, ou démarrer l'intervention planifiée. */
export type StartCodePurpose = 'ARRIVAL' | 'SCHEDULED_START';

/** Le code n'est utile qu'avant l'arrivée, ou avant le démarrage d'une intervention planifiée. */
export function startCodePurpose(state: {
  arrived: boolean;
  quoteStatus: string | null;
  interventionStarted: boolean;
}): StartCodePurpose | null {
  if (!state.arrived) return 'ARRIVAL';
  if (state.quoteStatus === 'SCHEDULED' && !state.interventionStarted)
    return 'SCHEDULED_START';
  return null;
}

/** Erreur à renvoyer au technicien pour un code refusé (rien pour 'ok'). */
export function startCodeError(result: StartCodeCheck): ApiException | null {
  switch (result) {
    case 'ok':
      return null;
    case 'locked':
      return new ApiException(
        HttpStatus.CONFLICT,
        `Code bloqué après ${START_CODE_MAX_ATTEMPTS} erreurs : demandez un nouveau code au restaurateur`,
        'start_code_locked',
      );
    case 'invalid':
      return new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Code incorrect : vérifiez-le auprès du restaurateur',
        'start_code_invalid',
      );
    default:
      return new ApiException(
        HttpStatus.CONFLICT,
        'Aucun code de démarrage pour cette mission',
        'start_code_missing',
      );
  }
}

const NO_CODE = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'Aucun code à donner pour le moment : le technicien est déjà sur place, ou l’intervention a démarré',
    'start_code_not_needed',
  );

/**
 * Code de démarrage d'une affectation (4 chiffres) : créé à l'acceptation, lu et renouvelé par l'organisation
 * cliente (RLS), jamais lu par le technicien. Il remplace les 10 minutes de présence pour valider l'arrivée sur
 * place, ou pour démarrer une intervention planifiée. Usage unique : remplacé dès qu'il a servi.
 */
@Injectable()
export class StartCodesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: DispatchSettingsService,
  ) {}

  /** À l'acceptation, dans la transaction de l'appelant (contexte « dispatch ») : insertion sans relecture. */
  async create(
    tx: Tx,
    assignment: { id: string; organizationId: string },
  ): Promise<void> {
    await tx.assignmentStartCode.createMany({
      data: [
        {
          organizationId: assignment.organizationId,
          assignmentId: assignment.id,
          code: newStartCode(),
        },
      ],
    });
  }

  /**
   * Compare le code saisi par le technicien, sans jamais le lire (fonction SECURITY DEFINER) : une erreur est
   * comptée, 5 erreurs bloquent le code ; un code juste est aussitôt remplacé. Hors transaction : l'erreur
   * comptée n'est pas annulée par l'échec de l'opération qui suit.
   */
  async check(assignmentId: string, code: string): Promise<StartCodeCheck> {
    const [row] = await this.prisma.client.$queryRaw<
      { result: StartCodeCheck }[]
    >`SELECT app.check_assignment_start_code(${assignmentId}::uuid, ${code}, ${newStartCode()}) AS result`;
    return row?.result ?? 'missing';
  }

  /** Vérifie le code et lève l'erreur adaptée s'il est refusé. */
  async verify(assignmentId: string, code: string): Promise<void> {
    const error = startCodeError(await this.check(assignmentId, code));
    if (error) throw error;
  }

  /** Code de la demande pour le restaurateur, s'il sert encore (avant l'arrivée ou le démarrage planifié). */
  async forRequest(
    access: OrganizationAccess,
    serviceRequestId: string,
  ): Promise<StartCodeViewDto> {
    const [assignment, rule] = await Promise.all([
      this.activeAssignment(serviceRequestId),
      this.settings.current(),
    ]);
    return {
      start_code: assignment
        ? this.toDto(access, assignment, rule.arrivalMinutes)
        : null,
    };
  }

  /** Nouveau code (le précédent est perdu, erreurs remises à zéro). */
  async renew(
    access: OrganizationAccess,
    serviceRequestId: string,
  ): Promise<StartCodeViewDto> {
    if (access.organization.status === 'SUSPENDED')
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Organisation suspendue : aucune action possible',
        'organization_suspended',
      );
    const assignment = await this.activeAssignment(serviceRequestId);
    if (!assignment || !purposeOf(assignment)) throw NO_CODE();
    await this.renewForAssignment(assignment.id, assignment.organizationId);
    return this.forRequest(access, serviceRequestId);
  }

  /** Nouveau code pour une affectation de l'organisation cliente (sous RLS ; créé s'il manquait). */
  async renewForAssignment(
    assignmentId: string,
    organizationId: string,
  ): Promise<void> {
    await this.prisma.client.assignmentStartCode.upsert({
      where: { assignmentId },
      create: { organizationId, assignmentId, code: newStartCode() },
      update: { code: newStartCode(), failedAttempts: 0, lockedAt: null },
    });
  }

  private async activeAssignment(serviceRequestId: string) {
    return this.prisma.client.assignment.findFirst({
      where: { serviceRequestId, status: 'ACTIVE' },
      select: ASSIGNMENT_SELECT,
    });
  }

  private toDto(
    access: OrganizationAccess,
    assignment: AssignmentRow,
    presenceMinutes: number,
  ): StartCodeDto | null {
    const purpose = purposeOf(assignment);
    if (!purpose || !assignment.startCode) return null;
    return {
      code: assignment.startCode.code,
      locked: assignment.startCode.lockedAt !== null,
      purpose,
      presence_minutes: presenceMinutes,
      allowed_actions:
        access.organization.status === 'SUSPENDED' ? [] : ['renew'],
    };
  }
}

const ASSIGNMENT_SELECT = {
  id: true,
  organizationId: true,
  arrivalConfirmedAt: true,
  // La RLS ne montre le code qu'à l'organisation cliente
  startCode: { select: { code: true, lockedAt: true } },
  quote: { select: { status: true } },
  intervention: { select: { id: true } },
} as const;

type AssignmentRow = {
  id: string;
  organizationId: string;
  arrivalConfirmedAt: Date | null;
  startCode: { code: string; lockedAt: Date | null } | null;
  quote: { status: string } | null;
  intervention: { id: string } | null;
};

function purposeOf(assignment: AssignmentRow): StartCodePurpose | null {
  return startCodePurpose({
    arrived: assignment.arrivalConfirmedAt !== null,
    quoteStatus: assignment.quote?.status ?? null,
    interventionStarted: assignment.intervention !== null,
  });
}
