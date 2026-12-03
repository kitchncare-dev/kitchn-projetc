import { Injectable, Logger } from '@nestjs/common';
import {
  deadlineStage,
  EXPIRY_GRACE_DAYS,
  type DeadlineStage,
} from '../technicians/compliance.js';
import { startOfToday } from '../technicians/technician.mapper.js';
import {
  TechniciansService,
  type TechnicianDocumentDeadline,
} from '../technicians/technicians.service.js';
import { NotificationsService } from './notifications.service.js';

/** Page du front où le technicien gère ses justificatifs. */
export const TECHNICIAN_DOCUMENTS_PATH = '/technicien/dossier';

const DAY_MS = 24 * 60 * 60 * 1000;
const formatDate = (date: Date) =>
  new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'long',
    timeZone: 'UTC',
  }).format(date);

function message(
  stage: DeadlineStage,
  deadline: TechnicianDocumentDeadline,
): { title: string; body: string } {
  const label = deadline.documentTypeLabel;
  const expires = formatDate(deadline.expiresOn);
  const blockedOn = formatDate(
    new Date(deadline.expiresOn.getTime() + (EXPIRY_GRACE_DAYS + 1) * DAY_MS),
  );
  switch (stage) {
    case 'expiring_soon':
      return {
        title: `Justificatif bientôt expiré : ${label}`,
        body: `Votre justificatif « ${label} » expire le ${expires}.\nDéposez dès maintenant un justificatif à jour pour continuer à recevoir des demandes sans interruption.`,
      };
    case 'expired':
      return {
        title: `Justificatif expiré : ${label}`,
        body: `Votre justificatif « ${label} » a expiré le ${expires}.\nSans nouveau justificatif, votre compte sera suspendu temporairement à partir du ${blockedOn} : vous ne recevrez plus de demandes.`,
      };
    case 'blocked':
      return {
        title: `Compte suspendu : ${label} expiré`,
        body: `Votre justificatif « ${label} » a expiré le ${expires} : vous ne recevez plus de demandes.\nLa suspension est levée dès le dépôt d’un justificatif valable.`,
      };
  }
}

/**
 * Alertes quotidiennes sur les justificatifs exigés des techniciens (F12, R20) : 3 semaines avant l'expiration,
 * à l'expiration (7 jours de grâce), au blocage. Une alerte par étape et par échéance (dedupe_key) : rejouer la
 * tâche n'envoie rien de plus ; un nouveau justificatif (nouvelle échéance) relance le cycle.
 */
@Injectable()
export class DocumentAlertsService {
  private readonly logger = new Logger(DocumentAlertsService.name);

  constructor(
    private readonly technicians: TechniciansService,
    private readonly notifications: NotificationsService,
  ) {}

  async run(today: Date = startOfToday()): Promise<{ sent: number }> {
    let sent = 0;
    for (const deadline of await this.technicians.documentDeadlines()) {
      const stage = deadlineStage(deadline.expiresOn, today);
      if (!stage) continue;
      const expiresOn = deadline.expiresOn.toISOString().slice(0, 10);
      const created = await this.notifications.notify(
        {
          id: deadline.userId,
          email: deadline.email,
          firstName: deadline.firstName,
        },
        {
          type: `technician_document.${stage}`,
          ...message(stage, deadline),
          link: TECHNICIAN_DOCUMENTS_PATH,
          data: {
            document_type: deadline.documentTypeCode,
            expires_on: expiresOn,
          },
          dedupeKey: `technician_document.${stage}:${deadline.technicianProfileId}:${deadline.documentTypeCode}:${expiresOn}`,
          email: true,
        },
      );
      if (created) sent++;
    }
    this.logger.log(`Alertes des justificatifs : ${sent} envoyée(s).`);
    return { sent };
  }
}
