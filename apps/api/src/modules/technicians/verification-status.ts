import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { TechnicianVerificationStatus } from '../../generated/prisma/client.js';

/** Actions sur un dossier technicien, et le statut auquel chacune mène. */
export const TRANSITIONS = {
  submit: { from: ['DRAFT', 'CHANGES_REQUESTED'], to: 'SUBMITTED' },
  start_review: { from: ['SUBMITTED'], to: 'IN_REVIEW' },
  request_changes: { from: ['IN_REVIEW'], to: 'CHANGES_REQUESTED' },
  accept: { from: ['IN_REVIEW'], to: 'ACCEPTED' },
  refuse: { from: ['IN_REVIEW'], to: 'REFUSED' },
  suspend: { from: ['ACCEPTED'], to: 'SUSPENDED' },
  reinstate: { from: ['SUSPENDED'], to: 'ACCEPTED' },
} as const satisfies Record<
  string,
  {
    from: readonly TechnicianVerificationStatus[];
    to: TechnicianVerificationStatus;
  }
>;

export type TechnicianAction = keyof typeof TRANSITIONS;

/** Le technicien complète son dossier (profil, justificatifs) seulement dans ces statuts. */
export const EDITABLE_STATUSES: readonly TechnicianVerificationStatus[] = [
  'DRAFT',
  'CHANGES_REQUESTED',
];

/** Justificatifs : ajout possible pendant la constitution du dossier, et pour un renouvellement une fois accepté. */
export const DOCUMENT_UPLOAD_STATUSES: readonly TechnicianVerificationStatus[] =
  ['DRAFT', 'CHANGES_REQUESTED', 'ACCEPTED', 'SUSPENDED'];

/** Statut d'arrivée d'une action, ou 409 si elle n'est pas permise depuis le statut actuel. */
export function nextStatus(
  current: TechnicianVerificationStatus,
  action: TechnicianAction,
): TechnicianVerificationStatus {
  const transition = TRANSITIONS[action];
  if (!(transition.from as readonly string[]).includes(current)) {
    throw new ApiException(
      HttpStatus.CONFLICT,
      `Action impossible depuis le statut ${current}`,
      'invalid_transition',
    );
  }
  return transition.to;
}

/** Actions possibles depuis un statut (pour allowed_actions). */
export function availableActions(
  current: TechnicianVerificationStatus,
  actions: readonly TechnicianAction[],
): TechnicianAction[] {
  return actions.filter((action) =>
    (TRANSITIONS[action].from as readonly string[]).includes(current),
  );
}
