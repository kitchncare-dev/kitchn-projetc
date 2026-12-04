import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { CatalogService } from '../catalog/catalog.service.js';
import {
  Geocoder,
  GeocodingUnavailableError,
  type GeoPoint,
} from '../geocoding/geocoder.js';
import { departmentFromPostalCode } from './departments.js';
import { DocumentTypesService } from './document-types.service.js';
import type {
  CreateTimeOffDto,
  OnlineStatusDto,
  ReplaceSkillsDto,
  SetAvailabilityDto,
  SetServiceAreaDto,
  TechnicianCoverageDto,
  TimeOffDto,
} from './dto/coverage.dto.js';
import {
  complianceOf,
  PROFILE_INCLUDE,
  startOfToday,
  type ProfileRow,
} from './technician.mapper.js';
import { normalizeWeeklyHours, type WeeklySlot } from './weekly-hours.js';

/** Fuseau des horaires habituels (France métropolitaine, R13). */
export const TIME_ZONE = 'Europe/Paris';
/** Une absence dure au plus un an. */
const MAX_TIME_OFF_MS = 366 * 24 * 3600 * 1000;

const unprocessable = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

/** Technicien pouvant intervenir (F14) : identifiants et distance à l'adresse demandée (km), sans autre donnée. */
export interface TechnicianCandidate {
  technicianProfileId: string;
  organizationId: string;
  distanceKm: number | null;
}

export interface CandidateCriteria {
  /** Position du lieu d'intervention (établissement géocodé), ou null */
  location: GeoPoint | null;
  /** Département du lieu d'intervention (couverture par département entier), ou null */
  departmentCode: string | null;
  equipmentTypeId?: string | null;
  categoryId?: string | null;
  /** Moment de l'intervention : horaires habituels et absences pris en compte ; null = sans contrainte d'horaire */
  at?: Date | null;
}

type ServiceAreaRow = {
  address_line1: string;
  address_line2: string | null;
  postal_code: string;
  city: string;
  country_code: string;
  department_code: string;
  latitude: number;
  longitude: number;
  radius_km: number;
  department_codes: string[];
  geocoded_at: Date;
};

type TimeOffRow = {
  id: string;
  startsAt: Date;
  endsAt: Date;
  reason: string | null;
  cancelledAt: Date | null;
  createdAt: Date;
};

function toTimeOffDto(block: TimeOffRow): TimeOffDto {
  return {
    id: block.id,
    starts_at: block.startsAt.toISOString(),
    ends_at: block.endsAt.toISOString(),
    reason: block.reason,
    cancelled_at: block.cancelledAt?.toISOString() ?? null,
    created_at: block.createdAt.toISOString(),
  };
}

function weeklyHoursOf(value: unknown): WeeklySlot[] {
  return Array.isArray(value) ? (value as WeeklySlot[]) : [];
}

/**
 * Couverture d'un technicien (F11) : compétences (catégories et types du catalogue), zone d'intervention
 * (adresse de départ géocodée + rayon, départements entiers ; métropole uniquement, R13), disponibilité
 * (interrupteur, horaires habituels, absences). Prépare la recherche des techniciens pour F14.
 */
@Injectable()
export class TechnicianCoverageService {
  private readonly logger = new Logger(TechnicianCoverageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly catalog: CatalogService,
    private readonly geocoder: Geocoder,
    private readonly documentTypes: DocumentTypesService,
  ) {}

  // ------------------------------------------------------------------ lecture

  async getOwn(userId: string): Promise<TechnicianCoverageDto> {
    return this.toDto(await this.requireOwn(userId), true);
  }

  /** Lecture par l'administration (RLS : admin:technician.read ou .verify). */
  async getForAdmin(profileId: string): Promise<TechnicianCoverageDto> {
    const profile = await this.prisma.client.technicianProfile.findUnique({
      where: { id: profileId },
      include: PROFILE_INCLUDE,
    });
    if (!profile) throw this.notFound();
    return this.toDto(profile, false);
  }

  // ------------------------------------------------------------------ compétences

  /** Remplace l'ensemble des compétences (retrait logique des compétences décochées). */
  async replaceSkills(
    userId: string,
    input: ReplaceSkillsDto,
  ): Promise<TechnicianCoverageDto> {
    const profile = await this.requireEditable(userId);
    await this.catalog.assertSelectableSkillTargets(
      input.category_ids,
      input.equipment_type_ids,
    );
    const categoryIds = new Set(input.category_ids);
    const typeIds = new Set(input.equipment_type_ids);
    await this.prisma.client.$transaction(async (tx) => {
      const existing = await tx.technicianSkill.findMany({
        where: { technicianProfileId: profile.id },
        select: {
          id: true,
          categoryId: true,
          equipmentTypeId: true,
          removedAt: true,
        },
      });
      const now = new Date();
      for (const skill of existing) {
        const wanted = skill.categoryId
          ? categoryIds.has(skill.categoryId)
          : typeIds.has(skill.equipmentTypeId ?? '');
        if (wanted && skill.removedAt) {
          await tx.technicianSkill.update({
            where: { id: skill.id },
            data: { removedAt: null },
            select: { id: true },
          });
        } else if (!wanted && !skill.removedAt) {
          await tx.technicianSkill.update({
            where: { id: skill.id },
            data: { removedAt: now },
            select: { id: true },
          });
        }
        if (skill.categoryId) categoryIds.delete(skill.categoryId);
        if (skill.equipmentTypeId) typeIds.delete(skill.equipmentTypeId);
      }
      const base = {
        organizationId: profile.organizationId,
        technicianProfileId: profile.id,
      };
      await tx.technicianSkill.createMany({
        data: [
          ...[...categoryIds].map((categoryId) => ({ ...base, categoryId })),
          ...[...typeIds].map((equipmentTypeId) => ({
            ...base,
            equipmentTypeId,
          })),
        ],
      });
    });
    return this.getOwn(userId);
  }

  // ------------------------------------------------------------------ zone

  /** Définit la zone : adresse de départ géocodée, rayon, départements entiers. */
  async setServiceArea(
    userId: string,
    input: SetServiceAreaDto,
  ): Promise<TechnicianCoverageDto> {
    const profile = await this.requireEditable(userId);
    const departmentCode = departmentFromPostalCode(input.postal_code);
    if (!departmentCode)
      throw unprocessable(
        'Adresse hors de France métropolitaine : seules les zones en métropole sont proposées pour l’instant',
        'unsupported_territory',
      );
    let point: GeoPoint | null;
    try {
      point = await this.geocoder.geocode({
        addressLine1: input.address_line1,
        addressLine2: input.address_line2 ?? null,
        postalCode: input.postal_code,
        city: input.city,
        countryCode: 'FR',
      });
    } catch (error) {
      if (!(error instanceof GeocodingUnavailableError)) throw error;
      this.logger.error(error.message);
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'La localisation des adresses est momentanément indisponible : réessayer plus tard',
        'geocoding_unavailable',
      );
    }
    if (!point)
      throw unprocessable(
        'Adresse introuvable : vérifier le numéro, la rue, le code postal et la ville',
        'address_not_found',
      );
    const departmentCodes = [...new Set(input.department_codes ?? [])].sort();
    await this.prisma.client.$executeRaw`
      INSERT INTO app.technician_service_areas AS a (
        technician_profile_id, organization_id, address_line1, address_line2, postal_code, city, country_code,
        department_code, location, radius_km, department_codes, geocoded_at, updated_at
      ) VALUES (
        ${profile.id}::uuid, ${profile.organizationId}::uuid, ${input.address_line1}, ${input.address_line2 ?? null},
        ${input.postal_code}, ${input.city}, 'FR', ${departmentCode},
        app.ST_SetSRID(app.ST_MakePoint(${point.longitude}::float8, ${point.latitude}::float8), 4326)::app.geography,
        ${input.radius_km}::int, ${departmentCodes}::varchar(3)[], now(), now()
      )
      ON CONFLICT (technician_profile_id) DO UPDATE SET
        address_line1 = EXCLUDED.address_line1, address_line2 = EXCLUDED.address_line2,
        postal_code = EXCLUDED.postal_code, city = EXCLUDED.city, department_code = EXCLUDED.department_code,
        location = EXCLUDED.location, radius_km = EXCLUDED.radius_km, department_codes = EXCLUDED.department_codes,
        geocoded_at = EXCLUDED.geocoded_at, updated_at = now()`;
    return this.getOwn(userId);
  }

  // ------------------------------------------------------------------ disponibilité

  /** Interrupteur « disponible » et horaires habituels (heure de Paris). */
  async setAvailability(
    userId: string,
    input: SetAvailabilityDto,
  ): Promise<TechnicianCoverageDto> {
    const profile = await this.requireEditable(userId);
    const result = normalizeWeeklyHours(input.weekly_hours);
    if ('errors' in result) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        `Horaires invalides : ${result.errors.join(' ; ')}`,
        'invalid_weekly_hours',
      );
    }
    const weeklyHours = result.slots.map((slot) => ({ ...slot }));
    await this.prisma.client.$transaction(async (tx) => {
      await tx.technicianProfile.update({
        where: { id: profile.id },
        data: { isAvailable: input.is_available },
        select: { id: true },
      });
      await tx.technicianAvailability.upsert({
        where: { technicianProfileId: profile.id },
        create: {
          technicianProfileId: profile.id,
          organizationId: profile.organizationId,
          weeklyHours,
        },
        update: { weeklyHours },
        select: { technicianProfileId: true },
      });
    });
    return this.getOwn(userId);
  }

  async listTimeOff(
    userId: string,
    includePast: boolean,
  ): Promise<TimeOffDto[]> {
    const profile = await this.requireOwn(userId);
    const blocks = await this.prisma.client.technicianCalendarBlock.findMany({
      where: {
        technicianProfileId: profile.id,
        kind: 'TIME_OFF',
        ...(includePast
          ? {}
          : { cancelledAt: null, endsAt: { gt: new Date() } }),
      },
      orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
      take: 500,
    });
    return blocks.map(toTimeOffDto);
  }

  async addTimeOff(
    userId: string,
    input: CreateTimeOffDto,
  ): Promise<TimeOffDto> {
    const profile = await this.requireEditable(userId);
    const startsAt = new Date(input.starts_at);
    const endsAt = new Date(input.ends_at);
    if (endsAt <= startsAt)
      throw unprocessable('La fin doit suivre le début', 'invalid_period');
    if (endsAt <= new Date())
      throw unprocessable('Cette période est déjà passée', 'period_in_past');
    if (endsAt.getTime() - startsAt.getTime() > MAX_TIME_OFF_MS)
      throw unprocessable('Une absence dure au plus un an', 'period_too_long');
    const block = await this.prisma.client.technicianCalendarBlock.create({
      data: {
        organizationId: profile.organizationId,
        technicianProfileId: profile.id,
        kind: 'TIME_OFF',
        startsAt,
        endsAt,
        reason: input.reason ?? null,
        createdById: userId,
      },
    });
    return toTimeOffDto(block);
  }

  /** Annule une absence en cours ou à venir (annulation logique). */
  async cancelTimeOff(userId: string, id: string): Promise<TimeOffDto> {
    const profile = await this.requireEditable(userId);
    const { count } =
      await this.prisma.client.technicianCalendarBlock.updateMany({
        where: {
          id,
          technicianProfileId: profile.id,
          kind: 'TIME_OFF',
          cancelledAt: null,
          endsAt: { gt: new Date() },
        },
        data: { cancelledAt: new Date() },
      });
    const block = await this.prisma.client.technicianCalendarBlock.findFirst({
      where: { id, technicianProfileId: profile.id, kind: 'TIME_OFF' },
    });
    if (!block)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Absence introuvable',
        'time_off_not_found',
      );
    if (count !== 1)
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Cette absence est déjà annulée ou terminée',
        'time_off_not_cancellable',
      );
    return toTimeOffDto(block);
  }

  // ------------------------------------------------------------------ recherche (F14)

  /**
   * Techniciens pouvant intervenir à un endroit, pour un type ou une catégorie, à un moment donné : accepté,
   * disponible, organisation active, compétent, dans la zone, dans ses horaires et hors absence. Du plus proche
   * au plus éloigné. Fonction SQL app.find_technician_candidates (SECURITY DEFINER : identifiants seulement).
   * À compléter par F14 : conformité des justificatifs (R20), charge, diffusion.
   */
  async findCandidates(
    criteria: CandidateCriteria,
  ): Promise<TechnicianCandidate[]> {
    const latitude = criteria.location?.latitude ?? null;
    const longitude = criteria.location?.longitude ?? null;
    const rows = await this.prisma.client.$queryRaw<
      {
        technician_profile_id: string;
        organization_id: string;
        distance_m: number | null;
      }[]
    >`
      SELECT technician_profile_id, organization_id, distance_m
      FROM app.find_technician_candidates(
        CASE WHEN ${latitude}::float8 IS NULL OR ${longitude}::float8 IS NULL THEN NULL
          ELSE app.ST_SetSRID(app.ST_MakePoint(${longitude}::float8, ${latitude}::float8), 4326)::app.geography END,
        ${criteria.departmentCode ?? null}::text,
        ${criteria.equipmentTypeId ?? null}::uuid,
        ${criteria.categoryId ?? null}::uuid,
        ${criteria.at ?? null}::timestamptz
      )`;
    return rows.map((row) => ({
      technicianProfileId: row.technician_profile_id,
      organizationId: row.organization_id,
      distanceKm:
        row.distance_m === null ? null : Math.round(row.distance_m / 100) / 10,
    }));
  }

  // ------------------------------------------------------------------ interne

  private notFound(): ApiException {
    return new ApiException(
      HttpStatus.NOT_FOUND,
      'Aucun dossier technicien pour ce compte',
      'technician_profile_not_found',
    );
  }

  /** En ligne / hors ligne (F14) : seulement pour qui a un dossier ; modifiable même avant validation. */
  async setOnline(userId: string, online: boolean): Promise<OnlineStatusDto> {
    const profile = await this.requireOwn(userId);
    const updated = await this.prisma.client.technicianProfile.update({
      where: { id: profile.id },
      data: { isOnline: online, onlineChangedAt: new Date() },
      select: { isOnline: true, onlineChangedAt: true },
    });
    return {
      online: updated.isOnline,
      changed_at: updated.onlineChangedAt?.toISOString() ?? null,
    };
  }

  async getOnline(userId: string): Promise<OnlineStatusDto> {
    const profile = await this.requireOwn(userId);
    return {
      online: profile.isOnline,
      changed_at: profile.onlineChangedAt?.toISOString() ?? null,
    };
  }

  private async requireOwn(userId: string): Promise<ProfileRow> {
    const profile = await this.prisma.client.technicianProfile.findUnique({
      where: { userId },
      include: PROFILE_INCLUDE,
    });
    if (!profile) throw this.notFound();
    return profile;
  }

  /** Couverture modifiable à tout moment, sauf dossier refusé ou organisation suspendue. */
  private async requireEditable(userId: string): Promise<ProfileRow> {
    const profile = await this.requireOwn(userId);
    if (profile.organization.status === 'SUSPENDED')
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Cette organisation est suspendue',
        'organization_suspended',
      );
    if (profile.verificationStatus === 'REFUSED')
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Le dossier a été refusé : la couverture ne se modifie plus',
        'technician_profile_locked',
      );
    return profile;
  }

  private async toDto(
    profile: ProfileRow,
    own: boolean,
  ): Promise<TechnicianCoverageDto> {
    const [skills, areas, availability, timeOff, types] = await Promise.all([
      this.prisma.client.technicianSkill.findMany({
        where: { technicianProfileId: profile.id, removedAt: null },
        include: { category: true, equipmentType: true },
      }),
      this.prisma.client.$queryRaw<ServiceAreaRow[]>`
        SELECT address_line1, address_line2, postal_code, city, country_code, department_code,
               app.ST_Y(location::app.geometry) AS latitude, app.ST_X(location::app.geometry) AS longitude,
               radius_km, department_codes, geocoded_at
        FROM app.technician_service_areas WHERE technician_profile_id = ${profile.id}::uuid`,
      this.prisma.client.technicianAvailability.findUnique({
        where: { technicianProfileId: profile.id },
      }),
      this.prisma.client.technicianCalendarBlock.findMany({
        where: {
          technicianProfileId: profile.id,
          kind: 'TIME_OFF',
          cancelledAt: null,
          endsAt: { gt: new Date() },
        },
        orderBy: [{ startsAt: 'asc' }, { id: 'asc' }],
        take: 50,
      }),
      this.documentTypes.list(),
    ]);
    const area = areas[0];
    const categories = skills
      .filter((skill) => skill.category)
      .map((skill) => ({
        id: skill.category!.id,
        name: skill.category!.name,
        thermal_class: skill.category!.thermalClass,
        is_active: skill.category!.isActive,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const equipmentTypes = skills
      .filter((skill) => skill.equipmentType)
      .map((skill) => ({
        id: skill.equipmentType!.id,
        name: skill.equipmentType!.name,
        category_id: skill.equipmentType!.categoryId,
        is_active: skill.equipmentType!.isActive,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    const canOperate = complianceOf(profile, types, startOfToday()).can_operate;
    const hasSkills = skills.length > 0;
    const editable =
      own &&
      profile.organization.status !== 'SUSPENDED' &&
      profile.verificationStatus !== 'REFUSED';
    return {
      technician_profile_id: profile.id,
      skills: { categories, equipment_types: equipmentTypes },
      service_area: area
        ? {
            address_line1: area.address_line1,
            address_line2: area.address_line2,
            postal_code: area.postal_code,
            city: area.city,
            country_code: area.country_code,
            department_code: area.department_code,
            location: { latitude: area.latitude, longitude: area.longitude },
            radius_km: area.radius_km,
            department_codes: area.department_codes,
            geocoded_at: area.geocoded_at.toISOString(),
          }
        : null,
      availability: {
        is_available: profile.isAvailable,
        weekly_hours: weeklyHoursOf(availability?.weeklyHours),
        time_zone: TIME_ZONE,
      },
      upcoming_time_off: timeOff.map(toTimeOffDto),
      readiness: {
        can_operate: canOperate,
        has_skills: hasSkills,
        has_service_area: Boolean(area),
        is_available: profile.isAvailable,
        receives_requests:
          canOperate && hasSkills && Boolean(area) && profile.isAvailable,
      },
      allowed_actions: editable ? ['update'] : [],
    };
  }
}
