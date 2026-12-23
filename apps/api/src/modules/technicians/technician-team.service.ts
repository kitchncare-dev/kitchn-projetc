import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import { PasswordService } from '../auth/password.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { UsersService } from '../users/users.service.js';
import type {
  CreateTeamTechnicianDto,
  TeamTechnicianCredentialsDto,
  TeamTechnicianDto,
} from './dto/team.dto.js';
import { TechnicianCoverageService } from './technician-coverage.service.js';

/** Caractères sans ambiguïté à la lecture (ni 0/O, ni 1/l/I) : le mot de passe est dicté ou recopié. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';

/** Mot de passe provisoire : 16 caractères tirés au hasard (≈ 92 bits), en 4 groupes. */
export function temporaryPassword(): string {
  const groups: string[] = [];
  for (let g = 0; g < 4; g += 1) {
    let group = '';
    for (let i = 0; i < 4; i += 1)
      group += ALPHABET[randomInt(ALPHABET.length)];
    groups.push(group);
  }
  return groups.join('-');
}

const TEAM_STRUCTURES = new Set(['COMPANY', 'CHR']);

const PROFILE_SELECT = {
  id: true,
  userId: true,
  organizationId: true,
  teamMember: true,
  leftTeamAt: true,
  verificationStatus: true,
  isAvailable: true,
  createdAt: true,
  user: {
    select: {
      firstName: true,
      lastName: true,
      email: true,
      phone: true,
      mustChangePassword: true,
    },
  },
} satisfies Prisma.TechnicianProfileSelect;
type TeamProfileRow = Prisma.TechnicianProfileGetPayload<{
  select: typeof PROFILE_SELECT;
}>;

const conflict = (detail: string, code: string) =>
  new ApiException(HttpStatus.CONFLICT, detail, code);
const NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Ce technicien ne fait pas partie de l’équipe',
    'team_technician_not_found',
  );

/**
 * Équipe d'une société de réparation ou d'un CHR (R14) : le propriétaire crée les comptes de ses techniciens (mot de
 * passe provisoire montré une fois, à changer à la première connexion), en renouvelle le mot de passe tant qu'il
 * est provisoire, et les retire. Chaque technicien a son profil (compétences, zone, horaires, en ligne) ; son
 * dossier est celui de l'organisation, dont il suit les décisions de l'administration.
 */
@Injectable()
export class TechnicianTeamService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly auth: AuthService,
    private readonly organizations: OrganizationsService,
    private readonly coverage: TechnicianCoverageService,
    private readonly audit: AuditService,
  ) {}

  async list(access: OrganizationAccess): Promise<TeamTechnicianDto[]> {
    const profiles = await this.prisma.client.technicianProfile.findMany({
      where: { organizationId: access.organization.id, leftTeamAt: null },
      select: PROFILE_SELECT,
      orderBy: [{ teamMember: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
    });
    return this.toDtos(profiles);
  }

  async create(
    access: OrganizationAccess,
    actorId: string,
    input: CreateTeamTechnicianDto,
  ): Promise<TeamTechnicianCredentialsDto> {
    const organization = access.organization;
    this.assertTeam(organization.technicianStructure);
    const dossier = await this.prisma.client.technicianProfile.findFirst({
      where: { organizationId: organization.id, teamMember: false },
      select: {
        verificationStatus: true,
        submittedAt: true,
        decidedAt: true,
        decidedById: true,
        decisionReason: true,
      },
    });
    if (!dossier)
      throw conflict(
        'Le dossier de l’organisation n’existe pas encore',
        'technician_profile_not_found',
      );
    if (
      dossier.verificationStatus === 'REFUSED' ||
      dossier.verificationStatus === 'SUSPENDED'
    )
      throw conflict(
        'Le dossier de l’organisation est refusé ou suspendu : impossible d’ajouter un technicien',
        'technician_dossier_closed',
      );
    const password = temporaryPassword();
    const passwordHash = await this.passwords.hash(password);
    let profileId: string;
    try {
      profileId = await this.prisma.client.$transaction(async (tx) => {
        const user = await this.users.create(
          {
            email: input.email,
            passwordHash,
            firstName: input.first_name,
            lastName: input.last_name,
            phone: input.phone ?? null,
            mustChangePassword: true,
          },
          tx,
        );
        await this.organizations.addTechnicianMember(
          tx,
          organization.id,
          user.id,
          actorId,
        );
        const profile = await tx.technicianProfile.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            phone: input.phone ?? null,
            teamMember: true,
            // Le statut suit celui du dossier de l'organisation (accepté : il peut recevoir des demandes), décision
            // comprise : un complément demandé exige son motif
            verificationStatus: dossier.verificationStatus,
            submittedAt: dossier.submittedAt,
            decidedAt: dossier.decidedAt,
            decidedById: dossier.decidedById,
            decisionReason: dossier.decisionReason,
          },
          select: { id: true },
        });
        await this.audit.record(
          {
            action: AuditAction.TeamTechnicianAdded,
            resourceType: AuditResource.TechnicianProfile,
            resourceId: profile.id,
            organizationId: organization.id,
            actorUserId: actorId,
            after: { user_id: user.id },
          },
          tx,
        );
        return profile.id;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === UNIQUE_VIOLATION
      )
        throw conflict(
          'Un compte existe déjà avec cette adresse e-mail',
          'email_taken',
        );
      throw error;
    }
    return {
      technician: await this.one(organization.id, profileId),
      temporary_password: password,
    };
  }

  /**
   * Nouveau mot de passe provisoire (le technicien a perdu le premier) : seulement tant qu'il n'a pas choisi le sien,
   * sinon ce serait prendre la main sur son compte. Ferme ses sessions.
   */
  async resetPassword(
    access: OrganizationAccess,
    actorId: string,
    profileId: string,
  ): Promise<TeamTechnicianCredentialsDto> {
    const profile = await this.member(access.organization.id, profileId);
    if (!profile.user.mustChangePassword)
      throw conflict(
        'Ce technicien a déjà choisi son mot de passe : il le réinitialise lui-même (« Mot de passe oublié »)',
        'password_already_chosen',
      );
    const password = temporaryPassword();
    const passwordHash = await this.passwords.hash(password);
    await this.prisma.client.$transaction(async (tx) => {
      await this.users.setTemporaryPassword(profile.userId, passwordHash, tx);
      await this.auth.revokeAllSessions(
        profile.userId,
        'temporary_password_reset',
        tx,
      );
      await this.audit.record(
        {
          action: AuditAction.TeamTechnicianPasswordReset,
          resourceType: AuditResource.TechnicianProfile,
          resourceId: profile.id,
          organizationId: access.organization.id,
          actorUserId: actorId,
        },
        tx,
      );
    });
    return {
      technician: await this.one(access.organization.id, profileId),
      temporary_password: password,
    };
  }

  /**
   * Retrait d'un technicien : refusé tant qu'il a une mission en cours. Son appartenance et ses sessions sont
   * fermées, il passe hors ligne et ne reçoit plus de propositions ; son historique reste.
   */
  async remove(
    access: OrganizationAccess,
    actorId: string,
    profileId: string,
  ): Promise<void> {
    const profile = await this.member(access.organization.id, profileId);
    const active = await this.prisma.client.assignment.count({
      where: { technicianProfileId: profile.id, status: 'ACTIVE' },
    });
    if (active > 0)
      throw conflict(
        'Ce technicien a une mission en cours : réaffectez-la ou attendez sa fin avant de le retirer',
        'technician_has_active_mission',
      );
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.technicianProfile.updateMany({
        where: { id: profile.id, leftTeamAt: null },
        data: {
          leftTeamAt: new Date(),
          isAvailable: false,
          isOnline: false,
          onlineUntil: null,
        },
      });
      if (count !== 1) throw NOT_FOUND();
      await this.organizations.revokeTechnicianMember(
        tx,
        access.organization.id,
        profile.userId,
        actorId,
      );
      await this.auth.revokeAllSessions(profile.userId, 'left_team', tx);
      await this.audit.record(
        {
          action: AuditAction.TeamTechnicianRemoved,
          resourceType: AuditResource.TechnicianProfile,
          resourceId: profile.id,
          organizationId: access.organization.id,
          actorUserId: actorId,
        },
        tx,
      );
    });
  }

  // ------------------------------------------------------------------ interne

  private assertTeam(structure: string | null): void {
    if (!structure || !TEAM_STRUCTURES.has(structure))
      throw conflict(
        'Un technicien indépendant travaille seul : son organisation n’accueille pas d’autre membre',
        'independent_technician_single_member',
      );
  }

  /** Technicien ajouté par l'équipe, encore membre (pas le propriétaire, qui tient le dossier). */
  private async member(
    organizationId: string,
    profileId: string,
  ): Promise<TeamProfileRow> {
    const profile = await this.prisma.client.technicianProfile.findFirst({
      where: {
        id: profileId,
        organizationId,
        teamMember: true,
        leftTeamAt: null,
      },
      select: PROFILE_SELECT,
    });
    if (!profile) throw NOT_FOUND();
    return profile;
  }

  private async one(
    organizationId: string,
    profileId: string,
  ): Promise<TeamTechnicianDto> {
    const profile = await this.prisma.client.technicianProfile.findFirst({
      where: { id: profileId, organizationId },
      select: PROFILE_SELECT,
    });
    if (!profile) throw NOT_FOUND();
    const [dto] = await this.toDtos([profile]);
    return dto!;
  }

  private async toDtos(
    profiles: TeamProfileRow[],
  ): Promise<TeamTechnicianDto[]> {
    if (profiles.length === 0) return [];
    const ids = profiles.map((profile) => profile.id);
    const [presence, missions] = await Promise.all([
      this.coverage.presence(ids),
      this.prisma.client.assignment.groupBy({
        by: ['technicianProfileId'],
        where: { technicianProfileId: { in: ids }, status: 'ACTIVE' },
        _count: { _all: true },
      }),
    ]);
    const active = new Map(
      missions.map((row) => [row.technicianProfileId, row._count._all]),
    );
    return profiles.map((profile) => {
      const activeMissions = active.get(profile.id) ?? 0;
      const actions: string[] = [];
      if (profile.teamMember && profile.user.mustChangePassword)
        actions.push('reset_password');
      if (profile.teamMember && activeMissions === 0) actions.push('remove');
      return {
        technician_profile_id: profile.id,
        user_id: profile.userId,
        first_name: profile.user.firstName,
        last_name: profile.user.lastName,
        email: profile.user.email,
        phone: profile.user.phone,
        role: profile.teamMember ? 'MEMBER' : 'OWNER',
        verification_status: profile.verificationStatus,
        provisional_account: profile.user.mustChangePassword,
        online: presence.get(profile.id)?.online ?? false,
        is_available: profile.isAvailable,
        active_missions: activeMissions,
        allowed_actions: actions,
        created_at: profile.createdAt.toISOString(),
      };
    });
  }
}
