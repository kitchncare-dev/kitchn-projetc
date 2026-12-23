import {
  HttpStatus,
  Injectable,
  UnprocessableEntityException,
} from '@nestjs/common';
import { parseDate } from '../../core/dates/dates.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import { Prisma } from '../../generated/prisma/client.js';
import { detectFileType } from '../files/file-type.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { DocumentTypesService } from './document-types.service.js';
import type {
  DownloadLinkDto,
  RegisterIndependentTechnicianDto,
  TechnicianDocumentDto,
  TechnicianProfileDto,
  UpdateTechnicianProfileDto,
  UploadTechnicianDocumentDto,
} from './dto/technician.dto.js';
import { isValidSiret } from './siret.js';
import {
  complianceOf,
  dossierOf,
  missingRequirements,
  PROFILE_INCLUDE,
  startOfToday,
  toDocumentDto,
  toOrganizationDto,
  type DocumentRow,
  type ProfileRow,
} from './technician.mapper.js';
import {
  DOCUMENT_UPLOAD_STATUSES,
  EDITABLE_STATUSES,
  nextStatus,
} from './verification-status.js';

/** Échéance d'un type de justificatif exigé pour un technicien accepté. */
export interface TechnicianDocumentDeadline {
  userId: string;
  email: string;
  firstName: string;
  technicianProfileId: string;
  documentTypeCode: string;
  documentTypeLabel: string;
  expiresOn: Date;
}

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const INVALID_SIRET = () =>
  new ApiException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'SIRET invalide : vérifier les 14 chiffres',
    'invalid_siret',
  );
/** Technicien d'une équipe : le dossier est celui de son organisation, tenu par le propriétaire (R14). */
const MANAGED = () =>
  conflict(
    'Votre dossier est celui de votre société : son propriétaire le tient à jour',
    'team_member_profile_managed',
  );
const LOCKED = () =>
  conflict(
    'Le dossier est en cours d’examen ou déjà décidé : il ne se modifie plus',
    'technician_profile_locked',
  );

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_VIOLATION
  );
}

/** Le technicien peut-il archiver ce justificatif ? Pas un justificatif accepté (il fait foi). */
function canArchive(document: DocumentRow, profile: ProfileRow): boolean {
  return (
    document.status !== 'ACCEPTED' &&
    DOCUMENT_UPLOAD_STATUSES.includes(profile.verificationStatus)
  );
}

/**
 * Dossier du technicien connecté (F10) : inscription en indépendant (organisation technicienne d'un seul membre,
 * SIRET obligatoire), complétion, justificatifs, soumission. Seul module qui écrit dans les tables des techniciens.
 * Une société de réparation et ses techniciens (structure COMPANY) viendront plus tard sur le même modèle.
 */
@Injectable()
export class TechniciansService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationsService,
    private readonly files: FilesService,
    private readonly documentTypes: DocumentTypesService,
  ) {}

  async register(
    userId: string,
    input: RegisterIndependentTechnicianDto,
  ): Promise<TechnicianProfileDto> {
    if (await this.findOwn(userId))
      throw conflict(
        'Un dossier technicien existe déjà pour ce compte',
        'technician_profile_exists',
      );
    if (!isValidSiret(input.siret)) throw INVALID_SIRET();
    try {
      await this.prisma.client.$transaction(async (tx) => {
        const organization =
          await this.organizations.createTechnicianOrganization(
            tx,
            userId,
            input.structure ?? 'INDEPENDENT',
            {
              legal_name: input.legal_name,
              siret: input.siret,
              trade_name: input.trade_name,
              legal_form: input.legal_form,
              address_line1: input.address_line1,
              address_line2: input.address_line2,
              postal_code: input.postal_code,
              city: input.city,
            },
          );
        await tx.technicianProfile.create({
          data: {
            organizationId: organization.id,
            userId,
            bio: input.bio ?? null,
            phone: input.phone ?? null,
          },
          select: { id: true },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw conflict(
          'Ce SIRET est déjà utilisé, ou ce compte a déjà un dossier',
          'siret_taken',
        );
      throw error;
    }
    return this.getOwn(userId);
  }

  async getOwn(userId: string): Promise<TechnicianProfileDto> {
    return this.toDto(await this.requireOwn(userId));
  }

  /** Modifie le dossier (brouillon ou complément demandé) : identité, coordonnées, présentation. */
  async updateOwn(
    userId: string,
    input: UpdateTechnicianProfileDto,
  ): Promise<TechnicianProfileDto> {
    const profile = await this.requireOwn(userId);
    if (profile.teamMember) throw MANAGED();
    this.assertOrganizationActive(profile);
    if (!EDITABLE_STATUSES.includes(profile.verificationStatus)) throw LOCKED();
    if (input.siret !== undefined && !isValidSiret(input.siret))
      throw INVALID_SIRET();
    try {
      await this.prisma.client.$transaction(async (tx) => {
        await this.organizations.updateTechnicianIdentity(
          tx,
          profile.organizationId,
          {
            legal_name: input.legal_name,
            siret: input.siret,
            trade_name: input.trade_name,
            legal_form: input.legal_form,
            address_line1: input.address_line1,
            address_line2: input.address_line2,
            postal_code: input.postal_code,
            city: input.city,
          },
        );
        await tx.technicianProfile.update({
          where: { id: profile.id },
          data: { bio: input.bio, phone: input.phone },
          select: { id: true },
        });
      });
    } catch (error) {
      if (isUniqueViolation(error))
        throw conflict('Ce SIRET est déjà utilisé', 'siret_taken');
      throw error;
    }
    return this.getOwn(userId);
  }

  async addDocument(
    userId: string,
    input: UploadTechnicianDocumentDto,
    upload: UploadedFileData | undefined,
  ): Promise<TechnicianDocumentDto> {
    const profile = await this.requireOwn(userId);
    if (profile.teamMember) throw MANAGED();
    this.assertOrganizationActive(profile);
    if (!DOCUMENT_UPLOAD_STATUSES.includes(profile.verificationStatus))
      throw LOCKED();
    const type = await this.documentTypes.getActiveByCode(input.document_type);
    let expiresOn: Date | null = null;
    if (input.expires_on) {
      expiresOn = parseDate(input.expires_on, 'expires_on');
      if (expiresOn < startOfToday())
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'Ce justificatif est déjà expiré : déposer un justificatif en cours de validité',
          'document_expired',
        );
    } else if (type.requiresExpiry) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Date d’expiration obligatoire pour ce justificatif (expires_on)',
        'expiry_date_required',
      );
    }
    const prepared = await this.files.prepare(upload);
    const documentId = await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        profile.organizationId,
        userId,
        prepared,
      );
      const created = await tx.technicianDocument.create({
        data: {
          organizationId: profile.organizationId,
          technicianProfileId: profile.id,
          documentTypeId: type.id,
          fileId: file.id,
          expiresOn,
          createdById: userId,
        },
        select: { id: true },
      });
      return created.id;
    });
    const refreshed = await this.requireOwn(userId);
    return this.documentDto(
      refreshed,
      refreshed.documents.find((document) => document.id === documentId)!,
    );
  }

  /** Retire un justificatif déposé par erreur (pas un justificatif déjà accepté). */
  async archiveDocument(
    userId: string,
    documentId: string,
  ): Promise<TechnicianDocumentDto> {
    const profile = await this.requireOwn(userId);
    if (profile.teamMember) throw MANAGED();
    const document = this.ownDocument(profile, documentId);
    if (!canArchive(document, profile))
      throw conflict(
        'Ce justificatif ne peut plus être retiré',
        'document_locked',
      );
    await this.prisma.client.technicianDocument.update({
      where: { id: documentId },
      data: { archivedAt: new Date() },
      select: { id: true },
    });
    const archived = { ...document, archivedAt: new Date() };
    return toDocumentDto(archived, startOfToday(), []);
  }

  async downloadDocument(
    userId: string,
    documentId: string,
  ): Promise<DownloadLinkDto> {
    const profile = await this.requireOwn(userId);
    const document = this.ownDocument(profile, documentId);
    const link = await this.files.signedUrl(document.fileId, {
      reader: profile.organizationId,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  /** Photo de profil (facultative) : une image seulement, montrée aux restaurateurs servis. */
  async setPhoto(
    userId: string,
    upload: UploadedFileData | undefined,
  ): Promise<TechnicianProfileDto> {
    const profile = await this.requireOwn(userId);
    this.assertOrganizationActive(profile);
    if (upload && upload.buffer.length > 0) {
      const type = detectFileType(upload.buffer);
      if (type && !type.startsWith('image/')) {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'La photo doit être une image : JPEG, PNG, WebP ou HEIC',
          'unsupported_file_type',
        );
      }
    }
    const prepared = await this.files.prepare(upload);
    await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        profile.organizationId,
        userId,
        prepared,
      );
      // Mise à jour scalaire : passer par la relation composite toucherait aussi organization_id
      await tx.technicianProfile.updateMany({
        where: { id: profile.id },
        data: { photoFileId: file.id },
      });
    });
    return this.getOwn(userId);
  }

  /** Retire la photo de profil (le fichier est conservé). */
  async removePhoto(userId: string): Promise<TechnicianProfileDto> {
    const profile = await this.requireOwn(userId);
    // Mise à jour scalaire : déconnecter la relation composite viderait aussi organization_id
    await this.prisma.client.technicianProfile.updateMany({
      where: { id: profile.id },
      data: { photoFileId: null },
    });
    return this.getOwn(userId);
  }

  /** Lien temporaire vers sa photo de profil. */
  async photoLink(userId: string): Promise<DownloadLinkDto> {
    const profile = await this.requireOwn(userId);
    if (!profile.photoFileId) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Aucune photo de profil',
        'technician_photo_not_found',
      );
    }
    const link = await this.files.signedUrl(profile.photoFileId, {
      reader: profile.organizationId,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  /** Soumet le dossier à l'administration : complet (SIRET, justificatifs exigés) sinon 422 détaillé. */
  async submit(userId: string): Promise<TechnicianProfileDto> {
    const profile = await this.requireOwn(userId);
    if (profile.teamMember) throw MANAGED();
    this.assertOrganizationActive(profile);
    const to = nextStatus(profile.verificationStatus, 'submit');
    const missing = missingRequirements(
      profile,
      await this.documentTypes.list(),
      startOfToday(),
    );
    if (missing.length > 0) {
      throw new UnprocessableEntityException({
        detail: 'Dossier incomplet',
        code: 'incomplete_profile',
        errors: missing.map((item) => ({
          field: item.field,
          messages: [item.message],
        })),
      });
    }
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.technicianProfile.updateMany({
        where: {
          id: profile.id,
          verificationStatus: profile.verificationStatus,
        },
        data: { verificationStatus: to, submittedAt: new Date() },
      });
      if (count !== 1)
        throw conflict('Le dossier a changé entre-temps', 'invalid_transition');
      await tx.technicianVerification.create({
        data: {
          organizationId: profile.organizationId,
          technicianProfileId: profile.id,
          fromStatus: profile.verificationStatus,
          toStatus: to,
          actorUserId: userId,
        },
        select: { id: true },
      });
    });
    return this.getOwn(userId);
  }

  /**
   * Profil d'un technicien qui peut opérer, ou null : accepté et non bloqué par un justificatif exigé expiré depuis
   * plus de 7 jours (R20). Seul un tel technicien reçoit des demandes réelles et intervient (F14, F16).
   */
  async findOperatingProfile(userId: string) {
    const profile = await this.prisma.client.technicianProfile.findFirst({
      where: { userId, verificationStatus: 'ACCEPTED', leftTeamAt: null },
      include: PROFILE_INCLUDE,
    });
    if (!profile) return null;
    const compliance = complianceOf(
      await dossierOf(this.prisma, profile),
      await this.documentTypes.list(),
      startOfToday(),
    );
    return compliance.can_operate
      ? {
          id: profile.id,
          organizationId: profile.organizationId,
          isAvailable: profile.isAvailable,
        }
      : null;
  }

  /**
   * Échéances des justificatifs exigés de tous les techniciens acceptés (alertes quotidiennes, F12, R20).
   * Lecture transversale par la fonction SQL app.technician_document_deadlines (SECURITY DEFINER).
   */
  async documentDeadlines(): Promise<TechnicianDocumentDeadline[]> {
    const rows = await this.prisma.client.$queryRaw<
      {
        user_id: string;
        email: string;
        first_name: string;
        technician_profile_id: string;
        document_type_code: string;
        document_type_label: string;
        expires_on: Date;
      }[]
    >`SELECT * FROM app.technician_document_deadlines()`;
    return rows.map((row) => ({
      userId: row.user_id,
      email: row.email,
      firstName: row.first_name,
      technicianProfileId: row.technician_profile_id,
      documentTypeCode: row.document_type_code,
      documentTypeLabel: row.document_type_label,
      expiresOn: row.expires_on,
    }));
  }

  // ------------------------------------------------------------------ interne

  private findOwn(userId: string): Promise<ProfileRow | null> {
    return this.prisma.client.technicianProfile.findUnique({
      where: { userId },
      include: PROFILE_INCLUDE,
    });
  }

  private async requireOwn(userId: string): Promise<ProfileRow> {
    const profile = await this.findOwn(userId);
    if (!profile) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Aucun dossier technicien pour ce compte',
        'technician_profile_not_found',
      );
    }
    return profile;
  }

  private ownDocument(profile: ProfileRow, documentId: string): DocumentRow {
    const document = profile.documents.find((item) => item.id === documentId);
    if (!document) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Justificatif introuvable',
        'technician_document_not_found',
      );
    }
    return document;
  }

  private assertOrganizationActive(profile: ProfileRow): void {
    if (profile.organization.status === 'SUSPENDED') {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Cette organisation est suspendue',
        'organization_suspended',
      );
    }
  }

  private documentDto(
    profile: ProfileRow,
    document: DocumentRow,
  ): TechnicianDocumentDto {
    return toDocumentDto(
      document,
      startOfToday(),
      canArchive(document, profile) ? ['download', 'archive'] : ['download'],
    );
  }

  private async toDto(profile: ProfileRow): Promise<TechnicianProfileDto> {
    const types = await this.documentTypes.list();
    // Technicien d'équipe : justificatifs et conformité de son organisation, rien à modifier lui-même
    const dossier = await dossierOf(this.prisma, profile);
    const missing = missingRequirements(dossier, types, startOfToday());
    const actions: string[] = [];
    const managed = profile.teamMember;
    if (!managed && EDITABLE_STATUSES.includes(profile.verificationStatus))
      actions.push('update');
    if (
      !managed &&
      DOCUMENT_UPLOAD_STATUSES.includes(profile.verificationStatus)
    )
      actions.push('upload_document');
    if (
      !managed &&
      EDITABLE_STATUSES.includes(profile.verificationStatus) &&
      missing.length === 0
    )
      actions.push('submit');
    return {
      id: profile.id,
      user_id: profile.userId,
      organization: toOrganizationDto(profile.organization),
      bio: profile.bio,
      phone: profile.phone,
      has_photo: profile.photoFileId !== null,
      verification_status: profile.verificationStatus,
      submitted_at: profile.submittedAt?.toISOString() ?? null,
      decided_at: profile.decidedAt?.toISOString() ?? null,
      decision_reason: profile.decisionReason,
      documents: managed
        ? []
        : profile.documents.map((document) =>
            this.documentDto(profile, document),
          ),
      missing_requirements: missing,
      compliance: complianceOf(dossier, types, startOfToday()),
      allowed_actions: actions,
      team_member: profile.teamMember,
      created_at: profile.createdAt.toISOString(),
    };
  }
}
