import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import {
  Prisma,
  type EquipmentCategory,
  type EquipmentType,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import type { AttributeSpec } from './attribute-values.js';
import { toAttributeDefinitionDto } from './attribute-definitions.service.js';
import { CatalogErrors } from './catalog-errors.js';
import type {
  CategoryDto,
  CategoryTreeDto,
  CreateCategoryDto,
  CreateEquipmentTypeDto,
  EquipmentTypeDetailDto,
  EquipmentTypeDto,
  SetTypeAttributesDto,
  ThermalClassValue,
  UpdateCategoryDto,
  UpdateEquipmentTypeDto,
} from './dto/catalog.dto.js';

type TypeWithCategory = EquipmentType & { category: EquipmentCategory };

export interface EquipmentTypeFilters {
  categoryId?: string;
  thermalClass?: ThermalClassValue;
  q?: string;
  /** undefined : tous (administration) */
  isActive?: boolean;
  /** Catalogue public : seulement les types dont toute la branche de catégories est active */
  onlyVisible?: boolean;
}

export function toCategoryDto(category: EquipmentCategory): CategoryDto {
  return {
    id: category.id,
    parent_id: category.parentId,
    thermal_class: category.thermalClass,
    name: category.name,
    position: category.position,
    is_active: category.isActive,
  };
}

export function toEquipmentTypeDto(type: TypeWithCategory): EquipmentTypeDto {
  return {
    id: type.id,
    category_id: type.categoryId,
    category_name: type.category.name,
    thermal_class: type.category.thermalClass,
    name: type.name,
    description: type.description,
    is_active: type.isActive,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_VIOLATION
  );
}

const byPosition = (a: EquipmentCategory, b: EquipmentCategory) =>
  a.position - b.position || a.name.localeCompare(b.name, 'fr');

/**
 * Catalogue de référence (F07) : catégories (racines fixes Chaud / Froid), types d'équipements et
 * caractéristiques attendues par type. Seul module qui écrit dans ces tables. Le catalogue est petit :
 * l'arborescence est chargée entière et calculée en mémoire.
 */
@Injectable()
export class CatalogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ catégories

  listCategories(): Promise<EquipmentCategory[]> {
    return this.prisma.client.equipmentCategory.findMany({
      orderBy: [{ position: 'asc' }, { name: 'asc' }],
    });
  }

  /** Arborescence publique : catégories actives dont tous les ancêtres sont actifs. */
  async categoryTree(): Promise<CategoryTreeDto[]> {
    const categories = await this.listCategories();
    const visible = this.visibleCategoryIds(categories);
    const build = (parentId: string | null): CategoryTreeDto[] =>
      categories
        .filter(
          (category) =>
            category.parentId === parentId && visible.has(category.id),
        )
        .sort(byPosition)
        .map((category) => ({
          id: category.id,
          thermal_class: category.thermalClass,
          name: category.name,
          position: category.position,
          children: build(category.id),
        }));
    return build(null);
  }

  async createCategory(input: CreateCategoryDto): Promise<EquipmentCategory> {
    const parent = await this.activeCategory(input.parent_id);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.equipmentCategory.create({
          data: {
            parentId: parent.id,
            thermalClass: parent.thermalClass,
            name: input.name,
            position: input.position ?? 0,
          },
        });
        await this.audit.record(
          {
            action: AuditAction.CategoryCreated,
            resourceType: AuditResource.Category,
            resourceId: created.id,
            after: toCategoryDto(created),
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw CatalogErrors.categoryNameTaken();
      throw error;
    }
  }

  async updateCategory(
    id: string,
    input: UpdateCategoryDto,
  ): Promise<EquipmentCategory> {
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const current = await tx.equipmentCategory.findUnique({
          where: { id },
        });
        if (!current) throw CatalogErrors.categoryNotFound();
        if (current.parentId === null) throw CatalogErrors.rootCategoryLocked();
        const updated = await tx.equipmentCategory.update({
          where: { id },
          data: {
            name: input.name,
            position: input.position,
            isActive: input.is_active,
          },
        });
        await this.audit.record(
          {
            action: AuditAction.CategoryUpdated,
            resourceType: AuditResource.Category,
            resourceId: id,
            before: toCategoryDto(current),
            after: toCategoryDto(updated),
          },
          tx,
        );
        return updated;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw CatalogErrors.categoryNameTaken();
      throw error;
    }
  }

  // ------------------------------------------------------------------ types

  async listTypes(
    filters: EquipmentTypeFilters,
    page: Page,
  ): Promise<Paginated<TypeWithCategory>> {
    const categories = await this.listCategories();
    let categoryIds: Set<string> | undefined;
    if (filters.categoryId) {
      if (!categories.some((category) => category.id === filters.categoryId))
        throw CatalogErrors.categoryNotFound();
      categoryIds = this.descendantIds(categories, filters.categoryId);
    }
    if (filters.onlyVisible) {
      const visible = this.visibleCategoryIds(categories);
      categoryIds = new Set(
        [...(categoryIds ?? visible)].filter((id) => visible.has(id)),
      );
    }
    const where: Prisma.EquipmentTypeWhereInput = {
      isActive: filters.isActive,
      categoryId: categoryIds ? { in: [...categoryIds] } : undefined,
      category: filters.thermalClass
        ? { thermalClass: filters.thermalClass }
        : undefined,
      name: filters.q
        ? { contains: filters.q, mode: 'insensitive' }
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.client.equipmentType.findMany({
        where,
        include: { category: true },
        orderBy: [{ name: 'asc' }, { id: 'asc' }],
        ...page,
      }),
      this.prisma.client.equipmentType.count({ where }),
    ]);
    return { items, total };
  }

  /**
   * Détail d'un type : chemin de catégories et caractéristiques attendues. Un type désactivé reste lisible
   * (is_active = false) : les équipements déjà déclarés (F08) y font référence.
   */
  async typeDetail(id: string): Promise<EquipmentTypeDetailDto> {
    const type = await this.prisma.client.equipmentType.findUnique({
      where: { id },
      include: {
        category: true,
        attributes: {
          where: { removedAt: null },
          include: { attributeDefinition: true },
          orderBy: { position: 'asc' },
        },
      },
    });
    if (!type) throw CatalogErrors.typeNotFound();
    const categories = await this.listCategories();
    const byId = new Map(categories.map((category) => [category.id, category]));
    const path: { id: string; name: string }[] = [];
    for (
      let current: EquipmentCategory | undefined = type.category;
      current;
      current = current.parentId ? byId.get(current.parentId) : undefined
    )
      path.unshift({ id: current.id, name: current.name });
    return Object.assign({}, toEquipmentTypeDto(type), {
      category_path: path,
      attributes: type.attributes.map((link) =>
        Object.assign({}, toAttributeDefinitionDto(link.attributeDefinition), {
          is_required: link.isRequired,
          position: link.position,
        }),
      ),
    });
  }

  /**
   * Type proposé à la saisie d'un équipement (F08) : actif, dans une branche de catégories active.
   * 422 sinon (un équipement existant garde son type, même désactivé ensuite).
   */
  async getSelectableType(id: string): Promise<EquipmentTypeDetailDto> {
    const type = await this.prisma.client.equipmentType.findUnique({
      where: { id },
    });
    const categories = await this.listCategories();
    if (
      !type ||
      !type.isActive ||
      !this.visibleCategoryIds(categories).has(type.categoryId)
    ) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Type de produit inconnu ou plus proposé : choisir « Autre » et saisir son nom',
        'unknown_equipment_type',
      );
    }
    return this.typeDetail(id);
  }

  /** Tous les types proposés à la saisie : reconnaissance d'un type dans un texte (F32). */
  async selectableTypeNames(): Promise<{ id: string; name: string }[]> {
    const visible = this.visibleCategoryIds(await this.listCategories());
    return this.prisma.client.equipmentType.findMany({
      where: { isActive: true, categoryId: { in: [...visible] } },
      select: { id: true, name: true },
    });
  }

  /**
   * Compétences d'un technicien (F11) : catégories et types proposés (actifs, dans une branche active).
   * 422 avec la liste des identifiants inconnus ou plus proposés.
   */
  async assertSelectableSkillTargets(
    categoryIds: readonly string[],
    typeIds: readonly string[],
  ): Promise<void> {
    const categories = await this.listCategories();
    const visible = this.visibleCategoryIds(categories);
    const types =
      typeIds.length === 0
        ? []
        : await this.prisma.client.equipmentType.findMany({
            where: { id: { in: [...typeIds] } },
            select: { id: true, isActive: true, categoryId: true },
          });
    const selectableTypes = new Set(
      types
        .filter((type) => type.isActive && visible.has(type.categoryId))
        .map((type) => type.id),
    );
    const unknown = [
      ...categoryIds.filter((id) => !visible.has(id)),
      ...typeIds.filter((id) => !selectableTypes.has(id)),
    ];
    if (unknown.length > 0) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        `Catégorie ou type d’équipement inconnu ou plus proposé : ${unknown.join(', ')}`,
        'unknown_skill',
      );
    }
  }

  /** Une catégorie et toutes ses sous-catégories (filtre « catégorie » des équipements, F08) ; 404 si inconnue. */
  async categoryWithDescendants(categoryId: string): Promise<string[]> {
    const categories = await this.listCategories();
    if (!categories.some((category) => category.id === categoryId))
      throw CatalogErrors.categoryNotFound();
    return [...this.descendantIds(categories, categoryId)];
  }

  /** Caractéristiques attendues d'un type, pour valider les valeurs d'un équipement (F08, validateAttributeValues). */
  async attributeSpecs(typeId: string): Promise<AttributeSpec[]> {
    const detail = await this.typeDetail(typeId);
    return detail.attributes.map((attribute) => ({
      code: attribute.code,
      label: attribute.label,
      valueType: attribute.value_type as AttributeSpec['valueType'],
      allowedValues: attribute.allowed_values,
      isRequired: attribute.is_required,
    }));
  }

  async createType(input: CreateEquipmentTypeDto): Promise<TypeWithCategory> {
    const category = await this.activeCategory(input.category_id);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const created = await tx.equipmentType.create({
          data: {
            categoryId: category.id,
            name: input.name,
            description: input.description ?? null,
          },
          include: { category: true },
        });
        await this.audit.record(
          {
            action: AuditAction.EquipmentTypeCreated,
            resourceType: AuditResource.EquipmentType,
            resourceId: created.id,
            after: toEquipmentTypeDto(created),
          },
          tx,
        );
        return created;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw CatalogErrors.typeNameTaken();
      throw error;
    }
  }

  async updateType(
    id: string,
    input: UpdateEquipmentTypeDto,
  ): Promise<TypeWithCategory> {
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const current = await tx.equipmentType.findUnique({
          where: { id },
          include: { category: true },
        });
        if (!current) throw CatalogErrors.typeNotFound();
        if (input.category_id && input.category_id !== current.categoryId) {
          const target = await this.activeCategory(input.category_id);
          if (target.thermalClass !== current.category.thermalClass)
            throw CatalogErrors.thermalClassMismatch();
        }
        const updated = await tx.equipmentType.update({
          where: { id },
          data: {
            categoryId: input.category_id,
            name: input.name,
            description: input.description,
            isActive: input.is_active,
          },
          include: { category: true },
        });
        await this.audit.record(
          {
            action: AuditAction.EquipmentTypeUpdated,
            resourceType: AuditResource.EquipmentType,
            resourceId: id,
            before: toEquipmentTypeDto(current),
            after: toEquipmentTypeDto(updated),
          },
          tx,
        );
        return updated;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw CatalogErrors.typeNameTaken();
      throw error;
    }
  }

  /** Remplace l'ensemble ordonné des caractéristiques d'un type (retrait logique des autres). */
  async setTypeAttributes(
    id: string,
    input: SetTypeAttributesDto,
  ): Promise<EquipmentTypeDetailDto> {
    const ids = input.attributes.map(
      (attribute) => attribute.attribute_definition_id,
    );
    if (new Set(ids).size !== ids.length)
      throw CatalogErrors.unknownAttributeDefinition();
    const before = await this.typeDetail(id);
    const known = await this.prisma.client.equipmentAttributeDefinition.count({
      where: { id: { in: ids } },
    });
    if (known !== ids.length) throw CatalogErrors.unknownAttributeDefinition();

    await this.prisma.client.$transaction(async (tx) => {
      await tx.equipmentTypeAttribute.updateMany({
        where: {
          equipmentTypeId: id,
          removedAt: null,
          attributeDefinitionId: { notIn: ids },
        },
        data: { removedAt: new Date() },
      });
      for (const [position, attribute] of input.attributes.entries()) {
        const key = {
          equipmentTypeId: id,
          attributeDefinitionId: attribute.attribute_definition_id,
        };
        await tx.equipmentTypeAttribute.upsert({
          where: { equipmentTypeId_attributeDefinitionId: key },
          create: { ...key, isRequired: attribute.is_required, position },
          update: {
            isRequired: attribute.is_required,
            position,
            removedAt: null,
          },
        });
      }
      const summary = (detail: EquipmentTypeDetailDto) =>
        detail.attributes.map((attribute) => ({
          code: attribute.code,
          is_required: attribute.is_required,
        }));
      await this.audit.record(
        {
          action: AuditAction.EquipmentTypeAttributesUpdated,
          resourceType: AuditResource.EquipmentType,
          resourceId: id,
          before: { attributes: summary(before) },
          after: {
            attributes: input.attributes.map((attribute) => ({
              attribute_definition_id: attribute.attribute_definition_id,
              is_required: attribute.is_required,
            })),
          },
        },
        tx,
      );
    });
    return this.typeDetail(id);
  }

  // ------------------------------------------------------------------ aides

  private async activeCategory(id: string): Promise<EquipmentCategory> {
    const categories = await this.listCategories();
    const category = categories.find((candidate) => candidate.id === id);
    if (!category) throw CatalogErrors.categoryNotFound();
    if (!this.visibleCategoryIds(categories).has(id))
      throw CatalogErrors.categoryInactive();
    return category;
  }

  /** Catégories actives dont tous les ancêtres sont actifs. */
  private visibleCategoryIds(categories: EquipmentCategory[]): Set<string> {
    const byId = new Map(categories.map((category) => [category.id, category]));
    const visible = new Set<string>();
    for (const category of categories) {
      let current: EquipmentCategory | undefined = category;
      let ok = true;
      while (current) {
        if (!current.isActive) {
          ok = false;
          break;
        }
        current = current.parentId ? byId.get(current.parentId) : undefined;
      }
      if (ok) visible.add(category.id);
    }
    return visible;
  }

  /** La catégorie et toutes ses sous-catégories. */
  private descendantIds(
    categories: EquipmentCategory[],
    rootId: string,
  ): Set<string> {
    const result = new Set([rootId]);
    let added = true;
    while (added) {
      added = false;
      for (const category of categories) {
        if (
          category.parentId &&
          result.has(category.parentId) &&
          !result.has(category.id)
        ) {
          result.add(category.id);
          added = true;
        }
      }
    }
    return result;
  }
}
