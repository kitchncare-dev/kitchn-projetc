import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { toPage } from '../../core/pagination/pagination.js';
import { Prisma } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { detectFileType } from '../files/file-type.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import {
  Geocoder,
  GeocodingUnavailableError,
  type GeoPoint,
} from '../geocoding/geocoder.js';
import {
  OrganizationAccessService,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import { departmentFromPostalCode } from '../technicians/departments.js';
import type { DownloadLinkDto } from '../technicians/dto/technician.dto.js';
import {
  OWN_SPARE_PART_ACTIONS,
  type CreateSparePartDto,
  type ListOwnSparePartsQueryDto,
  type OwnSparePartDto,
  type OwnSparePartsDto,
  type SearchSparePartsQueryDto,
  type SparePartContactDto,
  type SparePartDto,
  type SparePartOrigin,
  type SparePartsPageDto,
  type UpdateSparePartDto,
} from './dto/spare-part.dto.js';

const PART_INCLUDE = {
  equipmentType: { select: { id: true, name: true } },
} as const;

/** Point de départ des distances. */
type Origin = GeoPoint & { from: SparePartOrigin };

type PartRow = Prisma.SparePartGetPayload<{ include: typeof PART_INCLUDE }>;

const NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Pièce introuvable ou retirée',
    'spare_part_not_found',
  );
const unprocessable = (detail: string, code: string) =>
  new ApiException(HttpStatus.UNPROCESSABLE_ENTITY, detail, code);

/** Motif LIKE : caractères spéciaux neutralisés (échappement par défaut : barre oblique inverse). */
const likeEscape = (value: string) => value.replace(/[\\%_]/g, '\\$&');
/** Référence comparée sans espaces, tirets ni casse : « TH 55-20 » trouve « th5520 ». */
const normalizeReference = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Pièces détachées (F31, décisions du propriétaire du 2026-12-23) : le service technique d'un CHR propose les
 * pièces de son stock pour qu'un technicien les trouve vite. Tout utilisateur connecté les voit (une fois le dossier
 * du CHR accepté) et obtient les coordonnées pour appeler ; ni réservation ni paiement sur la plateforme.
 */
@Injectable()
export class SparePartsService {
  private readonly logger = new Logger(SparePartsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly geocoder: Geocoder,
    private readonly access: OrganizationAccessService,
  ) {}

  // --- Gestion par le CHR ---------------------------------------------------------------------------------------

  async listOwn(
    access: OrganizationAccess,
    query: ListOwnSparePartsQueryDto = {},
  ): Promise<OwnSparePartsDto> {
    this.assertSeller(access);
    const { take, skip } = toPage(query);
    const text = query.q
      ? { contains: query.q, mode: 'insensitive' as const }
      : undefined;
    const where: Prisma.SparePartWhereInput = {
      organizationId: access.organization.id,
      status: 'AVAILABLE',
      ...(text
        ? {
            OR: [
              { name: text },
              { brand: text },
              { reference: text },
              { externalRef: text },
            ],
          }
        : {}),
    };
    const [rows, total, visible] = await Promise.all([
      this.prisma.client.sparePart.findMany({
        where,
        include: PART_INCLUDE,
        orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
        take,
        skip,
      }),
      this.prisma.client.sparePart.count({ where }),
      this.isVisibleSeller(access.organization.id),
    ]);
    return {
      items: rows.map((row) => this.toOwnDto(row, visible)),
      total,
      visible,
    };
  }

  async create(
    access: OrganizationAccess,
    userId: string,
    input: CreateSparePartDto,
  ): Promise<OwnSparePartDto> {
    this.assertSeller(access);
    const departmentCode = this.department(input.postal_code);
    await this.assertEquipmentType(input.equipment_type_id);
    const point = await this.locate(input);
    const created = await this.prisma.client.$transaction(async (tx) => {
      const part = await tx.sparePart.create({
        data: {
          organizationId: access.organization.id,
          createdById: userId,
          name: input.name,
          reference: input.reference ?? null,
          brand: input.brand ?? null,
          equipmentTypeId: input.equipment_type_id ?? null,
          condition: input.condition,
          quantity: input.quantity,
          priceCents: input.price_cents ?? null,
          description: input.description ?? null,
          addressLine1: input.address_line1,
          postalCode: input.postal_code,
          city: input.city,
          departmentCode,
          latitude: point?.latitude ?? null,
          longitude: point?.longitude ?? null,
          contactName: input.contact_name,
          contactPhone: input.contact_phone,
        },
        include: PART_INCLUDE,
      });
      await this.audit.record(
        {
          action: AuditAction.SparePartCreated,
          resourceType: AuditResource.SparePart,
          resourceId: part.id,
          organizationId: access.organization.id,
          actorUserId: userId,
          after: { name: part.name, quantity: part.quantity },
        },
        tx,
      );
      return part;
    });
    return this.toOwnDto(
      created,
      await this.isVisibleSeller(access.organization.id),
    );
  }

  async update(
    access: OrganizationAccess,
    userId: string,
    partId: string,
    input: UpdateSparePartDto,
  ): Promise<OwnSparePartDto> {
    this.assertSeller(access);
    const current = await this.findOwn(access, partId);
    const data: Prisma.SparePartUncheckedUpdateManyInput = {};
    if (input.name !== undefined) data.name = input.name;
    if (input.reference !== undefined) data.reference = input.reference;
    if (input.brand !== undefined) data.brand = input.brand;
    if (input.equipment_type_id !== undefined) {
      await this.assertEquipmentType(input.equipment_type_id);
      data.equipmentTypeId = input.equipment_type_id;
    }
    if (input.condition !== undefined) data.condition = input.condition;
    if (input.quantity !== undefined) data.quantity = input.quantity;
    if (input.price_cents !== undefined) data.priceCents = input.price_cents;
    if (input.description !== undefined) data.description = input.description;
    if (input.contact_name !== undefined) data.contactName = input.contact_name;
    if (input.contact_phone !== undefined)
      data.contactPhone = input.contact_phone;
    const place = {
      address_line1: input.address_line1 ?? current.addressLine1,
      postal_code: input.postal_code ?? current.postalCode,
      city: input.city ?? current.city,
    };
    if (
      place.address_line1 !== current.addressLine1 ||
      place.postal_code !== current.postalCode ||
      place.city !== current.city
    ) {
      data.addressLine1 = place.address_line1;
      data.postalCode = place.postal_code;
      data.city = place.city;
      data.departmentCode = this.department(place.postal_code);
      const point = await this.locate(place);
      data.latitude = point?.latitude ?? null;
      data.longitude = point?.longitude ?? null;
    }
    const changed = Object.keys(data);
    if (changed.length > 0)
      await this.prisma.client.$transaction(async (tx) => {
        // Mise à jour scalaire : passer par une relation composite toucherait aussi organization_id
        const { count } = await tx.sparePart.updateMany({
          where: {
            id: partId,
            organizationId: access.organization.id,
            status: 'AVAILABLE',
          },
          data,
        });
        if (count !== 1) throw NOT_FOUND();
        await this.audit.record(
          {
            action: AuditAction.SparePartUpdated,
            resourceType: AuditResource.SparePart,
            resourceId: partId,
            organizationId: access.organization.id,
            actorUserId: userId,
            after: { fields: changed },
          },
          tx,
        );
      });
    return this.getOwn(access, partId);
  }

  async withdraw(
    access: OrganizationAccess,
    userId: string,
    partId: string,
  ): Promise<void> {
    this.assertSeller(access);
    await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.sparePart.updateMany({
        where: {
          id: partId,
          organizationId: access.organization.id,
          status: 'AVAILABLE',
        },
        data: { status: 'WITHDRAWN', withdrawnAt: new Date() },
      });
      if (count !== 1) throw NOT_FOUND();
      await this.audit.record(
        {
          action: AuditAction.SparePartWithdrawn,
          resourceType: AuditResource.SparePart,
          resourceId: partId,
          organizationId: access.organization.id,
          actorUserId: userId,
        },
        tx,
      );
    });
  }

  /** Photo de la pièce (facultative) : une image seulement. */
  async setPhoto(
    access: OrganizationAccess,
    userId: string,
    partId: string,
    upload: UploadedFileData | undefined,
  ): Promise<OwnSparePartDto> {
    this.assertSeller(access);
    await this.findOwn(access, partId);
    if (upload && upload.buffer.length > 0) {
      const type = detectFileType(upload.buffer);
      if (type && !type.startsWith('image/'))
        throw unprocessable(
          'La photo doit être une image : JPEG, PNG, WebP ou HEIC',
          'unsupported_file_type',
        );
    }
    const prepared = await this.files.prepare(upload);
    await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        access.organization.id,
        userId,
        prepared,
      );
      const { count } = await tx.sparePart.updateMany({
        where: {
          id: partId,
          organizationId: access.organization.id,
          status: 'AVAILABLE',
        },
        data: { photoFileId: file.id },
      });
      if (count !== 1) throw NOT_FOUND();
    });
    return this.getOwn(access, partId);
  }

  /** Retire la photo (le fichier est conservé). */
  async removePhoto(
    access: OrganizationAccess,
    partId: string,
  ): Promise<OwnSparePartDto> {
    this.assertSeller(access);
    const { count } = await this.prisma.client.sparePart.updateMany({
      where: {
        id: partId,
        organizationId: access.organization.id,
        status: 'AVAILABLE',
      },
      data: { photoFileId: null },
    });
    if (count !== 1) throw NOT_FOUND();
    return this.getOwn(access, partId);
  }

  // --- Recherche par tout utilisateur connecté ------------------------------------------------------------------

  /**
   * Pièces disponibles des CHR acceptés, de la plus proche à la plus lointaine du point de départ (voir `origin`),
   * ou les plus récentes d'abord (`sort=RECENT`, sans point de départ, adresse non localisée).
   */
  async search(
    userId: string,
    query: SearchSparePartsQueryDto,
  ): Promise<SparePartsPageDto> {
    const { take, skip } = toPage(query);
    const where = this.searchFilter(query);
    const origin = await this.origin(userId, query.from_establishment_id);
    const order =
      query.sort === 'RECENT'
        ? Prisma.empty
        : Prisma.sql`distance_m ASC NULLS LAST,`;
    const [ranked, [counted]] = await Promise.all([
      this.prisma.client.$queryRaw<{ id: string; distance_m: number | null }[]>`
        ${this.rankedSelect(origin)}
        WHERE s.status = 'AVAILABLE' AND s.quantity > 0
          AND s.organization_id IN (SELECT organization_id FROM app.spare_part_sellers())
          ${where}
        ORDER BY ${order} s.updated_at DESC, s.id DESC
        LIMIT ${take} OFFSET ${skip}`,
      this.prisma.client.$queryRaw<{ total: number }[]>`
        SELECT count(*)::int AS total FROM app.spare_parts s
        WHERE s.status = 'AVAILABLE' AND s.quantity > 0
          AND s.organization_id IN (SELECT organization_id FROM app.spare_part_sellers())
          ${where}`,
    ]);
    return {
      items: await this.loadPublic(ranked),
      total: counted?.total ?? 0,
      distance_from: origin?.from ?? null,
    };
  }

  async get(userId: string, partId: string): Promise<SparePartDto> {
    const origin = await this.origin(userId);
    const ranked = await this.prisma.client.$queryRaw<
      { id: string; distance_m: number | null }[]
    >`
      ${this.rankedSelect(origin)}
      WHERE s.id = ${partId}::uuid AND s.status = 'AVAILABLE' AND s.quantity > 0
        AND s.organization_id IN (SELECT organization_id FROM app.spare_part_sellers())`;
    const [item] = await this.loadPublic(ranked);
    if (!item) throw NOT_FOUND();
    return item;
  }

  /** Coordonnées pour appeler et retirer la pièce (choix du propriétaire : visibles de tout utilisateur connecté). */
  async contact(partId: string): Promise<SparePartContactDto> {
    const part = await this.findPublished(partId);
    const sellers = await this.sellerNames([part.organizationId]);
    return {
      seller_name: sellers.get(part.organizationId) ?? '',
      contact_name: part.contactName,
      contact_phone: part.contactPhone,
      address_line1: part.addressLine1,
      postal_code: part.postalCode,
      city: part.city,
      latitude: part.latitude,
      longitude: part.longitude,
    };
  }

  /**
   * Photo : la RLS limite déjà la lecture aux pièces publiées et à celles de son organisation ; un CHR voit donc la
   * photo des pièces qu'il prépare avant l'acceptation de son dossier, les autres non.
   */
  async photoLink(partId: string): Promise<DownloadLinkDto> {
    const part = await this.prisma.client.sparePart.findFirst({
      where: { id: partId, status: 'AVAILABLE', quantity: { gt: 0 } },
      select: { photoFileId: true },
    });
    if (!part) throw NOT_FOUND();
    if (!part.photoFileId)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Aucune photo pour cette pièce',
        'spare_part_photo_not_found',
      );
    const link = await this.files.signedUrl(part.photoFileId, { reader: null });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  // --- Interne ----------------------------------------------------------------------------------------------------

  /** Seul le service technique d'un CHR propose des pièces (décision du 2026-12-23). */
  assertSeller(access: OrganizationAccess): void {
    if (
      access.organization.type !== 'TECHNICIAN' ||
      access.organization.technicianStructure !== 'CHR'
    )
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Seul le service technique d’un CHR peut proposer des pièces',
        'spare_parts_chr_only',
      );
  }

  /** Département du lieu de retrait (métropole seulement). */
  department(postalCode: string): string {
    const code = departmentFromPostalCode(postalCode);
    if (!code)
      throw unprocessable(
        'Adresse hors de France métropolitaine : seules les adresses en métropole sont acceptées pour l’instant',
        'unsupported_territory',
      );
    return code;
  }

  private async assertEquipmentType(id: string | null | undefined) {
    if (!id) return;
    const type = await this.prisma.client.equipmentType.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!type)
      throw unprocessable(
        'Type d’équipement inconnu',
        'equipment_type_not_found',
      );
  }

  /** Position du lieu de retrait ; sans elle, la pièce est enregistrée mais pas triée par distance. */
  async locate(place: {
    address_line1: string;
    postal_code: string;
    city: string;
  }): Promise<GeoPoint | null> {
    try {
      return await this.geocoder.geocode({
        addressLine1: place.address_line1,
        postalCode: place.postal_code,
        city: place.city,
        countryCode: 'FR',
      });
    } catch (error) {
      if (!(error instanceof GeocodingUnavailableError)) throw error;
      this.logger.warn(error.message);
      return null;
    }
  }

  async isVisibleSeller(organizationId: string): Promise<boolean> {
    return (await this.sellerNames([organizationId])).has(organizationId);
  }

  private async sellerNames(ids: string[]): Promise<Map<string, string>> {
    if (ids.length === 0) return new Map();
    const rows = await this.prisma.client.$queryRaw<
      { organization_id: string; name: string }[]
    >`
      SELECT organization_id, name FROM app.spare_part_sellers()
      WHERE organization_id = ANY(${ids}::uuid[])`;
    return new Map(rows.map((row) => [row.organization_id, row.name]));
  }

  /**
   * Point de départ des distances : l'établissement demandé (restaurateur, s'il y a accès) ; sinon la zone
   * d'intervention du technicien ; sinon, pour un CHR sans zone, son dépôt : le lieu de retrait de sa dernière pièce.
   */
  private async origin(
    userId: string,
    establishmentId?: string,
  ): Promise<Origin | null> {
    if (establishmentId) {
      await this.assertEstablishment(userId, establishmentId);
      const [place] = await this.prisma.client.$queryRaw<GeoPoint[]>`
        SELECT app.ST_Y(location::app.geometry) AS latitude, app.ST_X(location::app.geometry) AS longitude
        FROM app.establishments WHERE id = ${establishmentId}::uuid AND location IS NOT NULL`;
      return place ? { ...place, from: 'ESTABLISHMENT' } : null;
    }
    const [area] = await this.prisma.client.$queryRaw<GeoPoint[]>`
      SELECT app.ST_Y(a.location::app.geometry) AS latitude, app.ST_X(a.location::app.geometry) AS longitude
      FROM app.technician_service_areas a
      JOIN app.technician_profiles p ON p.id = a.technician_profile_id
      WHERE p.user_id = ${userId}::uuid AND p.left_team_at IS NULL AND a.location IS NOT NULL
      LIMIT 1`;
    if (area) return { ...area, from: 'SERVICE_AREA' };
    const depot = await this.prisma.client.sparePart.findFirst({
      where: {
        latitude: { not: null },
        longitude: { not: null },
        organization: { memberships: { some: { userId, revokedAt: null } } },
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      select: { latitude: true, longitude: true },
    });
    if (depot?.latitude == null || depot.longitude == null) return null;
    return {
      latitude: depot.latitude,
      longitude: depot.longitude,
      from: 'DEPOT',
    };
  }

  /** 404 pour un établissement inexistant, d'une autre organisation ou non attribué au membre. */
  private async assertEstablishment(userId: string, id: string): Promise<void> {
    const organizationId = await this.access.organizationOfEstablishment(id);
    const access = organizationId
      ? await this.access.resolve(userId, organizationId)
      : null;
    if (
      !access?.permissions.has('establishment.read') ||
      !(await this.access.canAccessEstablishment(access, userId, id))
    )
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Établissement introuvable',
        'not_found',
      );
  }

  /** Identifiant et distance (m) depuis le point de départ, s'il est connu. */
  private rankedSelect(origin: Origin | null): Prisma.Sql {
    if (!origin)
      return Prisma.sql`SELECT s.id, NULL::float8 AS distance_m FROM app.spare_parts s`;
    return Prisma.sql`
      SELECT s.id,
        CASE WHEN s.latitude IS NULL THEN NULL
          ELSE app.ST_Distance(
            app.ST_SetSRID(app.ST_MakePoint(s.longitude, s.latitude), 4326)::app.geography,
            app.ST_SetSRID(app.ST_MakePoint(${origin.longitude}::float8, ${origin.latitude}::float8), 4326)::app.geography)
        END AS distance_m
      FROM app.spare_parts s`;
  }

  private searchFilter(query: SearchSparePartsQueryDto): Prisma.Sql {
    const parts: Prisma.Sql[] = [];
    if (query.q) {
      const pattern = `%${likeEscape(query.q)}%`;
      const reference = normalizeReference(query.q);
      parts.push(
        reference
          ? Prisma.sql`AND (s.name ILIKE ${pattern} OR s.brand ILIKE ${pattern} OR s.description ILIKE ${pattern}
              OR regexp_replace(lower(coalesce(s.reference, '')), '[^a-z0-9]', '', 'g') LIKE ${`%${reference}%`})`
          : Prisma.sql`AND (s.name ILIKE ${pattern} OR s.brand ILIKE ${pattern} OR s.description ILIKE ${pattern})`,
      );
    }
    if (query.equipment_type_id)
      parts.push(
        Prisma.sql`AND s.equipment_type_id = ${query.equipment_type_id}::uuid`,
      );
    if (query.department)
      parts.push(
        Prisma.sql`AND s.department_code = ${query.department.toUpperCase()}`,
      );
    return parts.length > 0 ? Prisma.join(parts, ' ') : Prisma.empty;
  }

  private async loadPublic(
    ranked: { id: string; distance_m: number | null }[],
  ): Promise<SparePartDto[]> {
    if (ranked.length === 0) return [];
    const rows = await this.prisma.client.sparePart.findMany({
      where: { id: { in: ranked.map((r) => r.id) } },
      include: PART_INCLUDE,
    });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const sellers = await this.sellerNames([
      ...new Set(rows.map((row) => row.organizationId)),
    ]);
    return ranked.flatMap(({ id, distance_m }) => {
      const row = byId.get(id);
      if (!row) return [];
      return [
        {
          ...this.common(row),
          place: {
            postal_code: row.postalCode,
            city: row.city,
            department_code: row.departmentCode,
          },
          distance_km:
            distance_m === null
              ? null
              : Math.round(Number(distance_m) / 100) / 10,
          seller_name: sellers.get(row.organizationId) ?? '',
        },
      ];
    });
  }

  private async findPublished(partId: string) {
    const [row] = await this.prisma.client.$queryRaw<{ id: string }[]>`
      SELECT s.id FROM app.spare_parts s
      WHERE s.id = ${partId}::uuid AND s.status = 'AVAILABLE' AND s.quantity > 0
        AND s.organization_id IN (SELECT organization_id FROM app.spare_part_sellers())`;
    if (!row) throw NOT_FOUND();
    return this.prisma.client.sparePart.findUniqueOrThrow({
      where: { id: row.id },
    });
  }

  private async findOwn(access: OrganizationAccess, partId: string) {
    const part = await this.prisma.client.sparePart.findFirst({
      where: {
        id: partId,
        organizationId: access.organization.id,
        status: 'AVAILABLE',
      },
      include: PART_INCLUDE,
    });
    if (!part) throw NOT_FOUND();
    return part;
  }

  private async getOwn(
    access: OrganizationAccess,
    partId: string,
  ): Promise<OwnSparePartDto> {
    const [part, visible] = await Promise.all([
      this.findOwn(access, partId),
      this.isVisibleSeller(access.organization.id),
    ]);
    return this.toOwnDto(part, visible);
  }

  private common(row: PartRow) {
    return {
      id: row.id,
      name: row.name,
      reference: row.reference,
      brand: row.brand,
      equipment_type: row.equipmentType
        ? { id: row.equipmentType.id, name: row.equipmentType.name }
        : null,
      condition: row.condition,
      quantity: row.quantity,
      price_cents: row.priceCents,
      description: row.description,
      has_photo: row.photoFileId !== null,
      updated_at: row.updatedAt.toISOString(),
    };
  }

  private toOwnDto(row: PartRow, visible: boolean): OwnSparePartDto {
    return {
      ...this.common(row),
      address_line1: row.addressLine1,
      postal_code: row.postalCode,
      city: row.city,
      contact_name: row.contactName,
      contact_phone: row.contactPhone,
      external_ref: row.externalRef,
      located: row.latitude !== null,
      // Une pièce épuisée (quantité 0, après un import) reste dans « Mes pièces » sans être publiée
      visible: visible && row.quantity > 0,
      allowed_actions: OWN_SPARE_PART_ACTIONS.filter(
        (action) => action !== 'remove_photo' || row.photoFileId !== null,
      ),
    };
  }
}
