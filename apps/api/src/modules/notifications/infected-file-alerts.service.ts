import { Injectable } from '@nestjs/common';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import type { InfectedFile } from '../files/file-scan.service.js';
import { NotificationsService } from './notifications.service.js';

/** Fichier infecté (ADR 0028) : trace dans le journal d'audit de l'administration, puis message au déposant. */
@Injectable()
export class InfectedFileAlerts {
  constructor(
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  async send(file: InfectedFile): Promise<void> {
    await this.audit.record({
      action: AuditAction.FileInfected,
      resourceType: AuditResource.File,
      resourceId: file.fileId,
      organizationId: file.organizationId,
      actorUserId: null,
      after: { signature: file.signature },
    });
    await this.notifications.notify(file.uploader, {
      type: 'file.infected',
      title: 'Fichier bloqué par l’antivirus',
      body: `Votre fichier « ${file.originalName} » contient un élément dangereux : il ne peut plus être ouvert et n’est montré à personne.\nVérifiez l’appareil d’où il vient, puis déposez une autre version.`,
      data: { file_id: file.fileId },
      dedupeKey: `file.infected:${file.fileId}`,
      email: true,
    });
  }
}
