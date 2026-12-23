import { formatDate } from '../../core/dates/dates.js';
import type { PrismaService } from '../../core/database/prisma.service.js';
import type {
  Prisma,
  TechnicianDocumentType,
} from '../../generated/prisma/client.js';
import { computeCompliance, expiresSoon } from './compliance.js';
import type {
  ComplianceDto,
  DocumentTypeDto,
  MissingRequirementDto,
  TechnicianDocumentDto,
  TechnicianOrganizationDto,
} from './dto/technician.dto.js';
import { isValidSiret } from './siret.js';

/** Justificatifs actifs (non archivés) d'un dossier, avec leur type et leur fichier. */
export const DOCUMENTS_INCLUDE = {
  where: { archivedAt: null },
  include: {
    documentType: true,
    file: { select: { originalName: true, mimeType: true, sizeBytes: true } },
  },
  orderBy: { createdAt: 'desc' },
} satisfies Prisma.TechnicianProfile$documentsArgs;

export const PROFILE_INCLUDE = {
  organization: true,
  documents: DOCUMENTS_INCLUDE,
} satisfies Prisma.TechnicianProfileInclude;

export type ProfileRow = Prisma.TechnicianProfileGetPayload<{
  include: typeof PROFILE_INCLUDE;
}>;
export type DocumentRow = ProfileRow['documents'][number];

/** Début du jour (UTC) : un justificatif qui expire aujourd'hui est encore valable aujourd'hui. */
export function startOfToday(now: Date = new Date()): Date {
  return new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
}

export function isExpired(
  document: { expiresOn: Date | null },
  today: Date,
): boolean {
  return document.expiresOn !== null && document.expiresOn < today;
}

/**
 * Ce qui manque à un dossier : SIRET valide, et pour chaque type de justificatif exigé (et actif), au moins un
 * justificatif non refusé et non expiré. Vide = dossier complet (soumission, acceptation, réintégration).
 */
export function missingRequirements(
  profile: ProfileRow,
  types: TechnicianDocumentType[],
  today: Date,
): MissingRequirementDto[] {
  const missing: MissingRequirementDto[] = [];
  const siret = profile.organization.siret;
  if (!siret || !isValidSiret(siret))
    missing.push({ field: 'siret', message: 'SIRET valide obligatoire' });
  for (const type of types) {
    if (!type.isActive || !type.isRequired) continue;
    const valid = profile.documents.some(
      (document) =>
        document.documentTypeId === type.id &&
        document.status !== 'REJECTED' &&
        !isExpired(document, today),
    );
    if (!valid)
      missing.push({
        field: `documents.${type.code}`,
        message: `${type.label} : à déposer (absent, refusé ou expiré)`,
      });
  }
  return missing;
}

export function toDocumentTypeDto(
  type: TechnicianDocumentType,
): DocumentTypeDto {
  return {
    id: type.id,
    code: type.code,
    label: type.label,
    description: type.description,
    is_required: type.isRequired,
    requires_expiry: type.requiresExpiry,
    is_active: type.isActive,
    position: type.position,
  };
}

export function toDocumentDto(
  document: DocumentRow,
  today: Date,
  allowedActions: string[],
): TechnicianDocumentDto {
  return {
    id: document.id,
    document_type: document.documentType.code,
    document_type_label: document.documentType.label,
    original_name: document.file.originalName,
    mime_type: document.file.mimeType,
    size_bytes: document.file.sizeBytes,
    expires_on: formatDate(document.expiresOn),
    is_expired: isExpired(document, today),
    expires_soon: expiresSoon(document.expiresOn, today),
    status: document.status,
    rejection_reason: document.rejectionReason,
    reviewed_at: document.reviewedAt?.toISOString() ?? null,
    archived_at: document.archivedAt?.toISOString() ?? null,
    created_at: document.createdAt.toISOString(),
    allowed_actions: allowedActions,
  };
}

export function toOrganizationDto(
  organization: ProfileRow['organization'],
): TechnicianOrganizationDto {
  return {
    id: organization.id,
    technician_structure: organization.technicianStructure ?? 'INDEPENDENT',
    legal_name: organization.legalName,
    trade_name: organization.tradeName,
    siret: organization.siret,
    legal_form: organization.legalForm,
    address_line1: organization.addressLine1,
    address_line2: organization.addressLine2,
    postal_code: organization.postalCode,
    city: organization.city,
    status: organization.status,
  };
}

/** Conformité R20 d'un dossier ; seul un technicien accepté et non bloqué peut opérer. */
export function complianceOf(
  profile: { verificationStatus: string; documents: ProfileRow['documents'] },
  types: TechnicianDocumentType[],
  today: Date,
): ComplianceDto {
  const compliance = computeCompliance(profile.documents, types, today);
  return {
    status: compliance.status,
    deadline: formatDate(compliance.deadline),
    document_types: compliance.document_types,
    can_operate:
      profile.verificationStatus === 'ACCEPTED' &&
      compliance.status !== 'BLOCKED',
  };
}

/**
 * Dossier qui fait foi pour un technicien (R14) : le sien, ou, pour un technicien d'équipe (société, CHR), celui de
 * son organisation (profil du propriétaire), dont il partage les justificatifs et la conformité.
 */
export async function dossierOf(
  prisma: PrismaService,
  profile: ProfileRow,
): Promise<ProfileRow> {
  if (!profile.teamMember) return profile;
  const dossier = await prisma.client.technicianProfile.findFirst({
    where: { organizationId: profile.organizationId, teamMember: false },
    include: PROFILE_INCLUDE,
  });
  return dossier ?? profile;
}
