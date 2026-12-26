import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Organization } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { UsersService } from '../users/users.service.js';
import type { InvitationDto } from './dto/member.dto.js';
import { OrganizationsService } from './organizations.service.js';

/** Durée de validité d'une invitation. */
export const INVITATION_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/** L'inscription ouvre une session sans vérifier l'adresse : sans ce contrôle, n'importe qui prendrait la place de l'invité. */
const EMAIL_NOT_VERIFIED = () =>
  new ApiException(
    HttpStatus.FORBIDDEN,
    'Confirmez d’abord votre adresse e-mail pour répondre à cette invitation',
    'email_not_verified',
  );
const INVITATION_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Invitation introuvable',
    'invitation_not_found',
  );

type InvitationRow = {
  id: string;
  organizationId: string;
  email: string;
  status: string;
  expiresAt: Date;
  createdAt: Date;
  organization: { legalName: string };
  role: { code: string };
};

function toDto(invitation: InvitationRow): InvitationDto {
  return {
    id: invitation.id,
    organization_id: invitation.organizationId,
    organization_name: invitation.organization.legalName,
    email: invitation.email,
    role: invitation.role.code,
    status: invitation.status,
    expires_at: invitation.expiresAt.toISOString(),
    created_at: invitation.createdAt.toISOString(),
  };
}

const INCLUDE = {
  organization: { select: { legalName: true } },
  role: { select: { code: true } },
} as const;

/**
 * Invitations (F04) : une adresse e-mail est invitée avec un rôle ; le compte qui porte cette adresse voit
 * l'invitation (GET /v1/me/invitations) et, une fois cette adresse vérifiée, l'accepte ou la refuse. Aucun e-mail n'est envoyé pour l'instant
 * (le module d'e-mail ajoutera une notification). Seul module qui écrit dans organization_invitations.
 */
@Injectable()
export class InvitationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly organizations: OrganizationsService,
    private readonly users: UsersService,
    private readonly audit: AuditService,
  ) {}

  /** Invite une adresse (une nouvelle invitation de la même adresse remplace la précédente). */
  async invite(
    organization: Organization,
    email: string,
    roleCode: string,
    invitedById: string,
  ): Promise<InvitationDto> {
    if (organization.technicianStructure === 'INDEPENDENT') {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Un technicien indépendant travaille seul : son organisation n’accueille pas d’autre membre',
        'independent_technician_single_member',
      );
    }
    // Société ou CHR : chaque technicien a son compte et son profil, créés depuis l'équipe (R14)
    if (organization.type === 'TECHNICIAN') {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Les techniciens de l’équipe s’ajoutent depuis la page « Équipe », avec leur compte',
        'technician_team_uses_accounts',
      );
    }
    const roleId = (
      await this.organizations.assertRoleForOrganization(organization, roleCode)
    ).id;
    const normalized = email.trim();
    const existingUser = await this.users.findByEmail(normalized);
    if (
      existingUser &&
      (await this.organizations.isActiveMember(
        organization.id,
        existingUser.id,
      ))
    ) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Cette personne est déjà membre',
        'already_member',
      );
    }
    const expiresAt = new Date(Date.now() + INVITATION_TTL_MS);
    const invitation = await this.prisma.client.$transaction(async (tx) => {
      const saved = await tx.organizationInvitation.upsert({
        where: {
          organizationId_email: {
            organizationId: organization.id,
            email: normalized,
          },
        },
        create: {
          organizationId: organization.id,
          email: normalized,
          roleId,
          invitedById,
          expiresAt,
        },
        update: {
          roleId,
          invitedById,
          expiresAt,
          status: 'PENDING',
          respondedAt: null,
        },
        include: INCLUDE,
      });
      await this.audit.record(
        {
          action: AuditAction.MemberInvited,
          resourceType: AuditResource.Invitation,
          resourceId: saved.id,
          actorUserId: invitedById,
          organizationId: organization.id,
          after: { email: saved.email, role: saved.role.code },
        },
        tx,
      );
      return saved;
    });
    return toDto(invitation);
  }

  /** Invitations en attente d'une organisation. */
  async listPendingForOrganization(
    organizationId: string,
  ): Promise<InvitationDto[]> {
    const invitations =
      await this.prisma.client.organizationInvitation.findMany({
        where: {
          organizationId,
          status: 'PENDING',
          expiresAt: { gt: new Date() },
        },
        include: INCLUDE,
        orderBy: { createdAt: 'desc' },
      });
    return invitations.map(toDto);
  }

  /** Invitations en attente adressées au compte connecté (par son adresse e-mail). */
  async listPendingForUser(userId: string): Promise<InvitationDto[]> {
    const user = await this.users.getById(userId);
    const invitations =
      await this.prisma.client.organizationInvitation.findMany({
        where: {
          email: user.email,
          status: 'PENDING',
          expiresAt: { gt: new Date() },
          organization: { archivedAt: null },
        },
        include: INCLUDE,
        orderBy: { createdAt: 'desc' },
      });
    return invitations.map(toDto);
  }

  /** Accepte une invitation adressée au compte connecté : il devient membre avec le rôle prévu. */
  async accept(invitationId: string, userId: string): Promise<InvitationDto> {
    return this.respond(invitationId, userId, 'ACCEPTED');
  }

  async decline(invitationId: string, userId: string): Promise<InvitationDto> {
    return this.respond(invitationId, userId, 'DECLINED');
  }

  private async respond(
    invitationId: string,
    userId: string,
    status: 'ACCEPTED' | 'DECLINED',
  ): Promise<InvitationDto> {
    const user = await this.users.getById(userId);
    const now = new Date();
    const invitation = await this.prisma.client.$transaction(async (tx) => {
      // Une invitation n'est visible que par le compte qui porte l'adresse invitée (sinon : introuvable)
      const current = await tx.organizationInvitation.findFirst({
        where: { id: invitationId, email: user.email },
        include: { organization: true, role: { select: { code: true } } },
      });
      if (!current || current.organization.archivedAt)
        throw INVITATION_NOT_FOUND();
      if (!user.emailVerifiedAt) throw EMAIL_NOT_VERIFIED();
      if (current.status !== 'PENDING') {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Cette invitation a déjà reçu une réponse',
          'invitation_not_pending',
        );
      }
      if (current.expiresAt <= now) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Cette invitation a expiré',
          'invitation_expired',
        );
      }
      // Membre ajouté AVANT de marquer l'invitation acceptée : la politique RLS d'insertion exige
      // une invitation en attente (ADR 0007). Si l'invitation a déjà reçu une réponse, la transaction annule tout.
      if (status === 'ACCEPTED') {
        await this.organizations.addMember(
          tx,
          current.organizationId,
          userId,
          current.roleId,
          current.invitedById,
        );
        await this.audit.record(
          {
            action: AuditAction.MemberJoined,
            resourceType: AuditResource.User,
            resourceId: userId,
            actorUserId: userId,
            organizationId: current.organizationId,
            after: { invitation_id: current.id, role: current.role.code },
          },
          tx,
        );
      }
      const { count } = await tx.organizationInvitation.updateMany({
        where: { id: current.id, status: 'PENDING' },
        data: { status, respondedAt: now },
      });
      if (count !== 1) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Cette invitation a déjà reçu une réponse',
          'invitation_not_pending',
        );
      }
      return tx.organizationInvitation.findUniqueOrThrow({
        where: { id: current.id },
        include: INCLUDE,
      });
    });
    return toDto(invitation);
  }
}
