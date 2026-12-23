import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type { Prisma } from '../../generated/prisma/client.js';
import {
  AuditAction,
  AuditResource,
  type AuditActionCode,
} from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { FilesService } from '../files/files.service.js';
import { DocumentTypesService } from './document-types.service.js';
import type {
  AdminTechnicianProfileDto,
  AdminTechnicianQueryDto,
  AdminTechnicianSummaryDto,
  DownloadLinkDto,
  TechnicianDocumentDto,
} from './dto/technician.dto.js';
import {
  complianceOf,
  DOCUMENTS_INCLUDE,
  missingRequirements,
  PROFILE_INCLUDE,
  startOfToday,
  toDocumentDto,
  toOrganizationDto,
  type DocumentRow,
} from './technician.mapper.js';
import {
  availableActions,
  nextStatus,
  type TechnicianAction,
} from './verification-status.js';

const ADMIN_INCLUDE = {
  ...PROFILE_INCLUDE,
  user: { select: { id: true, email: true, firstName: true, lastName: true } },
  verifications: { orderBy: { createdAt: 'asc' } },
} satisfies Prisma.TechnicianProfileInclude;

type AdminProfileRow = Prisma.TechnicianProfileGetPayload<{
  include: typeof ADMIN_INCLUDE;
}>;

const ADMIN_ACTIONS: readonly TechnicianAction[] = [
  'start_review',
  'request_changes',
  'accept',
  'refuse',
  'suspend',
  'reinstate',
];

const AUDIT_OF: Record<Exclude<TechnicianAction, 'submit'>, AuditActionCode> = {
  start_review: AuditAction.TechnicianReviewStarted,
  request_changes: AuditAction.TechnicianChangesRequested,
  accept: AuditAction.TechnicianAccepted,
  refuse: AuditAction.TechnicianRefused,
  suspend: AuditAction.TechnicianSuspended,
  reinstate: AuditAction.TechnicianReinstated,
};

const NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Dossier technicien introuvable',
    'technician_profile_not_found',
  );
const DOCUMENT_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Justificatif introuvable',
    'technician_document_not_found',
  );

function documentActions(document: DocumentRow): string[] {
  const actions = ['download'];
  if (document.status !== 'ACCEPTED') actions.push('accept');
  if (document.status !== 'REJECTED') actions.push('reject');
  return actions;
}

/**
 * Instruction des dossiers techniciens par l'administration (F10) : vérification, complément, acceptation, refus,
 * suspension, réintégration, revue des justificatifs. Chaque décision est datée, signée, motivée quand il le faut,
 * historisée (technician_verifications) et auditée. Accès transversal par des politiques RLS dédiées.
 */
@Injectable()
export class AdminTechniciansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly documentTypes: DocumentTypesService,
    private readonly audit: AuditService,
  ) {}

  async list(
    query: AdminTechnicianQueryDto,
    page: Page,
  ): Promise<Paginated<AdminTechnicianSummaryDto>> {
    const q = query.q;
    const contains = q
      ? { contains: q, mode: 'insensitive' as const }
      : undefined;
    // Dossiers seulement : les techniciens d'une équipe suivent celui de leur organisation (R14)
    const where: Prisma.TechnicianProfileWhereInput = {
      teamMember: false,
      verificationStatus: query.status,
      OR: q
        ? [
            { organization: { legalName: contains } },
            { organization: { siret: { startsWith: q } } },
            { user: { email: contains } },
            { user: { firstName: contains } },
            { user: { lastName: contains } },
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.client.technicianProfile.findMany({
        where,
        include: {
          organization: true,
          documents: DOCUMENTS_INCLUDE,
          user: {
            select: { id: true, email: true, firstName: true, lastName: true },
          },
        },
        // Les dossiers soumis depuis le plus longtemps d'abord
        orderBy: [
          { submittedAt: { sort: 'asc', nulls: 'last' } },
          { createdAt: 'desc' },
        ],
        ...page,
      }),
      this.prisma.client.technicianProfile.count({ where }),
    ]);
    const types = await this.documentTypes.list();
    const today = startOfToday();
    return {
      items: items.map((profile) => ({
        id: profile.id,
        user: {
          id: profile.user.id,
          email: profile.user.email,
          first_name: profile.user.firstName,
          last_name: profile.user.lastName,
        },
        legal_name: profile.organization.legalName,
        siret: profile.organization.siret,
        technician_structure:
          profile.organization.technicianStructure ?? 'INDEPENDENT',
        verification_status: profile.verificationStatus,
        compliance_status: complianceOf(profile, types, today).status,
        submitted_at: profile.submittedAt?.toISOString() ?? null,
        created_at: profile.createdAt.toISOString(),
      })),
      total,
    };
  }

  async detail(id: string): Promise<AdminTechnicianProfileDto> {
    const profile = await this.find(id);
    const today = startOfToday();
    const types = await this.documentTypes.list();
    const missing = missingRequirements(profile, types, today);
    return {
      id: profile.id,
      user_id: profile.userId,
      user: {
        id: profile.user.id,
        email: profile.user.email,
        first_name: profile.user.firstName,
        last_name: profile.user.lastName,
      },
      organization: toOrganizationDto(profile.organization),
      bio: profile.bio,
      phone: profile.phone,
      has_photo: profile.photoFileId !== null,
      team_member: profile.teamMember,
      verification_status: profile.verificationStatus,
      submitted_at: profile.submittedAt?.toISOString() ?? null,
      decided_at: profile.decidedAt?.toISOString() ?? null,
      decision_reason: profile.decisionReason,
      documents: profile.documents.map((document) =>
        toDocumentDto(document, today, documentActions(document)),
      ),
      missing_requirements: missing,
      compliance: complianceOf(profile, types, today),
      allowed_actions: availableActions(
        profile.verificationStatus,
        ADMIN_ACTIONS,
      ),
      verifications: profile.verifications.map((verification) => ({
        from_status: verification.fromStatus,
        to_status: verification.toStatus,
        reason: verification.reason,
        actor_user_id: verification.actorUserId,
        created_at: verification.createdAt.toISOString(),
      })),
      created_at: profile.createdAt.toISOString(),
    };
  }

  /**
   * Applique une décision. Accepter ou réintégrer exige un dossier complet (SIRET, justificatifs exigés non
   * refusés et non expirés) ; à l'acceptation, les justificatifs en attente sont acceptés.
   */
  async decide(
    id: string,
    action: Exclude<TechnicianAction, 'submit'>,
    actorId: string,
    reason?: string,
  ): Promise<AdminTechnicianProfileDto> {
    const profile = await this.find(id);
    // Un technicien d'équipe n'a pas de dossier propre : la décision se prend sur celui de son organisation
    if (profile.teamMember)
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Ce technicien fait partie d’une équipe : décider sur le dossier de son organisation',
        'team_member_profile_managed',
      );
    const to = nextStatus(profile.verificationStatus, action);
    if (action === 'accept' || action === 'reinstate') {
      const missing = missingRequirements(
        profile,
        await this.documentTypes.list(),
        startOfToday(),
      );
      if (missing.length > 0) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          `Dossier incomplet : ${missing.map((item) => item.message).join(' ; ')}`,
          'incomplete_profile',
        );
      }
    }
    const isDecision = action !== 'start_review';
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.technicianProfile.updateMany({
        where: { id, verificationStatus: profile.verificationStatus },
        data: {
          verificationStatus: to,
          ...(isDecision
            ? {
                decidedAt: now,
                decidedById: actorId,
                decisionReason: reason ?? null,
              }
            : {}),
        },
      });
      if (count !== 1)
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Le dossier a changé entre-temps',
          'invalid_transition',
        );
      // Équipe (société, CHR) : ses techniciens suivent la décision prise sur le dossier de l'organisation
      if (!profile.teamMember)
        await tx.technicianProfile.updateMany({
          where: {
            organizationId: profile.organizationId,
            teamMember: true,
            leftTeamAt: null,
          },
          data: {
            verificationStatus: to,
            ...(isDecision
              ? {
                  decidedAt: now,
                  decidedById: actorId,
                  decisionReason: reason ?? null,
                }
              : {}),
          },
        });
      if (action === 'accept') {
        await tx.technicianDocument.updateMany({
          where: {
            technicianProfileId: id,
            archivedAt: null,
            status: 'PENDING',
          },
          data: { status: 'ACCEPTED', reviewedAt: now, reviewedById: actorId },
        });
      }
      await tx.technicianVerification.create({
        data: {
          organizationId: profile.organizationId,
          technicianProfileId: id,
          fromStatus: profile.verificationStatus,
          toStatus: to,
          reason: reason ?? null,
          actorUserId: actorId,
        },
        select: { id: true },
      });
      await this.audit.record(
        {
          action: AUDIT_OF[action],
          resourceType: AuditResource.TechnicianProfile,
          resourceId: id,
          actorUserId: actorId,
          organizationId: profile.organizationId,
          before: { status: profile.verificationStatus },
          after: { status: to },
          reason: reason ?? null,
        },
        tx,
      );
    });
    return this.detail(id);
  }

  /** Accepte ou refuse un justificatif (renouvellement d'une assurance, par exemple). Audité. */
  async reviewDocument(
    documentId: string,
    accepted: boolean,
    actorId: string,
    reason?: string,
  ): Promise<TechnicianDocumentDto> {
    const current = await this.prisma.client.technicianDocument.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        archivedAt: true,
        status: true,
        organizationId: true,
      },
    });
    if (!current || current.archivedAt) throw DOCUMENT_NOT_FOUND();
    const status = accepted ? 'ACCEPTED' : 'REJECTED';
    const document = await this.prisma.client.$transaction(async (tx) => {
      const updated = await tx.technicianDocument.update({
        where: { id: documentId },
        data: {
          status,
          reviewedAt: new Date(),
          reviewedById: actorId,
          rejectionReason: accepted ? null : (reason ?? null),
        },
        include: PROFILE_INCLUDE.documents.include,
      });
      await this.audit.record(
        {
          action: accepted
            ? AuditAction.TechnicianDocumentAccepted
            : AuditAction.TechnicianDocumentRejected,
          resourceType: AuditResource.TechnicianDocument,
          resourceId: documentId,
          actorUserId: actorId,
          organizationId: current.organizationId,
          before: { status: current.status },
          after: { status },
          reason: accepted ? null : (reason ?? null),
        },
        tx,
      );
      return updated;
    });
    return toDocumentDto(document, startOfToday(), documentActions(document));
  }

  async downloadDocument(documentId: string): Promise<DownloadLinkDto> {
    const document = await this.prisma.client.technicianDocument.findUnique({
      where: { id: documentId },
      select: { fileId: true },
    });
    if (!document) throw DOCUMENT_NOT_FOUND();
    const link = await this.files.signedUrl(document.fileId, { reader: null });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  private async find(id: string): Promise<AdminProfileRow> {
    const profile = await this.prisma.client.technicianProfile.findUnique({
      where: { id },
      include: ADMIN_INCLUDE,
    });
    if (!profile) throw NOT_FOUND();
    return profile;
  }
}
