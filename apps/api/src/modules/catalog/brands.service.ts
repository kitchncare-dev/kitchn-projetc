import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import { Prisma, type EquipmentBrand } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { CatalogErrors } from './catalog-errors.js';
import type {
  AdminBrandDto,
  BrandDto,
  CreateBrandDto,
  UpdateBrandDto,
} from './dto/brand.dto.js';

const BRAND_NOT_FOUND = () =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    'Marque introuvable',
    'brand_not_found',
  );
const BRAND_NAME_TAKEN = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'Une marque porte déjà ce nom',
    'brand_name_taken',
  );

const WITH_TYPES = {
  equipmentTypes: {
    where: { removedAt: null },
    include: { equipmentType: { include: { category: true } } },
  },
} as const;

type BrandWithTypes = Prisma.EquipmentBrandGetPayload<{
  include: typeof WITH_TYPES;
}>;

export function toBrandDto(brand: EquipmentBrand): BrandDto {
  return { id: brand.id, name: brand.name, is_active: brand.isActive };
}

function toAdminBrandDto(brand: BrandWithTypes): AdminBrandDto {
  return Object.assign({}, toBrandDto(brand), {
    equipment_types: brand.equipmentTypes
      .map((link) => ({
        id: link.equipmentType.id,
        name: link.equipmentType.name,
        thermal_class: link.equipmentType.category.thermalClass,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
  });
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_VIOLATION
  );
}

/**
 * Marques d'équipements (F08) : suggestions à la saisie d'un équipement, filtrées par type de produit.
 * Données de référence du catalogue, gérées par l'administration (admin:catalog.manage), auditées.
 */
@Injectable()
export class BrandsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Suggestions : marques actives, éventuellement limitées à un type de produit. */
  async suggest(
    filters: { equipmentTypeId?: string; q?: string },
    page: Page,
  ): Promise<Paginated<EquipmentBrand>> {
    return this.findPage(
      {
        isActive: true,
        equipmentTypeId: filters.equipmentTypeId,
        q: filters.q,
      },
      page,
    );
  }

  /** Toutes les marques actives : reconnaissance d'une marque dans un texte (F32). */
  activeNames(): Promise<{ id: string; name: string }[]> {
    return this.prisma.client.equipmentBrand.findMany({
      where: { isActive: true },
      select: { id: true, name: true },
    });
  }

  async listForAdmin(
    filters: { equipmentTypeId?: string; q?: string; isActive?: boolean },
    page: Page,
  ): Promise<Paginated<AdminBrandDto>> {
    const result = await this.findPage(filters, page);
    const brands = await this.prisma.client.equipmentBrand.findMany({
      where: { id: { in: result.items.map((brand) => brand.id) } },
      include: WITH_TYPES,
    });
    const byId = new Map(brands.map((brand) => [brand.id, brand]));
    return {
      items: result.items.map((brand) =>
        toAdminBrandDto(byId.get(brand.id) as BrandWithTypes),
      ),
      total: result.total,
    };
  }

  /** Marque active (pour un équipement) ; 422 si elle n'existe pas ou n'est plus proposée. */
  async getSelectable(id: string): Promise<EquipmentBrand> {
    const brand = await this.prisma.client.equipmentBrand.findUnique({
      where: { id },
    });
    if (!brand || !brand.isActive) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Marque inconnue ou plus proposée : choisir « Autre » et saisir son nom',
        'unknown_brand',
      );
    }
    return brand;
  }

  async create(input: CreateBrandDto): Promise<AdminBrandDto> {
    try {
      const brand = await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.equipmentBrand.create({
          data: { name: input.name },
          include: WITH_TYPES,
        });
        await this.audit.record(
          {
            action: AuditAction.BrandCreated,
            resourceType: AuditResource.Brand,
            resourceId: created.id,
            after: toBrandDto(created),
          },
          tx,
        );
        return created;
      });
      return toAdminBrandDto(brand);
    } catch (error) {
      if (isUniqueViolation(error)) throw BRAND_NAME_TAKEN();
      throw error;
    }
  }

  async update(id: string, input: UpdateBrandDto): Promise<AdminBrandDto> {
    try {
      const brand = await this.prisma.client.$transaction(async (tx) => {
        const current = await tx.equipmentBrand.findUnique({ where: { id } });
        if (!current) throw BRAND_NOT_FOUND();
        const updated = await tx.equipmentBrand.update({
          where: { id },
          data: { name: input.name, isActive: input.is_active },
          include: WITH_TYPES,
        });
        await this.audit.record(
          {
            action: AuditAction.BrandUpdated,
            resourceType: AuditResource.Brand,
            resourceId: id,
            before: toBrandDto(current),
            after: toBrandDto(updated),
          },
          tx,
        );
        return updated;
      });
      return toAdminBrandDto(brand);
    } catch (error) {
      if (isUniqueViolation(error)) throw BRAND_NAME_TAKEN();
      throw error;
    }
  }

  /** Remplace les types de produits d'une marque (retrait logique des autres liens). */
  async setEquipmentTypes(
    id: string,
    equipmentTypeIds: string[],
  ): Promise<AdminBrandDto> {
    const brand = await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.equipmentBrand.findUnique({
        where: { id },
        include: WITH_TYPES,
      });
      if (!current) throw BRAND_NOT_FOUND();
      const known = await tx.equipmentType.count({
        where: { id: { in: equipmentTypeIds } },
      });
      if (known !== equipmentTypeIds.length) throw CatalogErrors.typeNotFound();
      await tx.equipmentBrandType.updateMany({
        where: {
          brandId: id,
          removedAt: null,
          equipmentTypeId: { notIn: equipmentTypeIds },
        },
        data: { removedAt: new Date() },
      });
      for (const equipmentTypeId of equipmentTypeIds) {
        await tx.equipmentBrandType.upsert({
          where: { brandId_equipmentTypeId: { brandId: id, equipmentTypeId } },
          create: { brandId: id, equipmentTypeId },
          update: { removedAt: null },
        });
      }
      await this.audit.record(
        {
          action: AuditAction.BrandTypesUpdated,
          resourceType: AuditResource.Brand,
          resourceId: id,
          before: {
            equipment_type_ids: current.equipmentTypes
              .map((link) => link.equipmentTypeId)
              .sort(),
          },
          after: { equipment_type_ids: [...equipmentTypeIds].sort() },
        },
        tx,
      );
      return tx.equipmentBrand.findUniqueOrThrow({
        where: { id },
        include: WITH_TYPES,
      });
    });
    return toAdminBrandDto(brand);
  }

  private async findPage(
    filters: { equipmentTypeId?: string; q?: string; isActive?: boolean },
    page: Page,
  ): Promise<Paginated<EquipmentBrand>> {
    const where: Prisma.EquipmentBrandWhereInput = {
      isActive: filters.isActive,
      name: filters.q
        ? { contains: filters.q, mode: 'insensitive' }
        : undefined,
      equipmentTypes: filters.equipmentTypeId
        ? {
            some: { equipmentTypeId: filters.equipmentTypeId, removedAt: null },
          }
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.client.equipmentBrand.findMany({
        where,
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...page,
      }),
      this.prisma.client.equipmentBrand.count({ where }),
    ]);
    return { items, total };
  }
}
