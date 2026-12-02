import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { toPage } from '../../core/pagination/pagination.js';
import { BrandsService, toBrandDto } from './brands.service.js';
import { CatalogService, toEquipmentTypeDto } from './catalog.service.js';
import { BrandQueryDto, PaginatedBrandsDto } from './dto/brand.dto.js';
import {
  CategoryTreeDto,
  EquipmentTypeDetailDto,
  EquipmentTypeQueryDto,
  PaginatedEquipmentTypesDto,
} from './dto/catalog.dto.js';

/** Catalogue de référence en lecture (F07) : catégories et types actifs, pour tout utilisateur connecté. */
@ApiTags('catalogue')
@ApiBearerAuth()
@Controller('v1/catalog')
export class CatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly brands: BrandsService,
  ) {}

  @Get('categories')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Arborescence des catégories actives (Chaud, Froid, sous-catégories)',
  })
  @ApiOkResponse({ type: [CategoryTreeDto] })
  categories(): Promise<CategoryTreeDto[]> {
    return this.catalog.categoryTree();
  }

  @Get('equipment-types')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Types d’équipements actifs (filtres : catégorie et ses sous-catégories, Chaud / Froid, recherche)',
  })
  @ApiOkResponse({ type: PaginatedEquipmentTypesDto })
  async types(
    @Query() query: EquipmentTypeQueryDto,
  ): Promise<PaginatedEquipmentTypesDto> {
    const page = await this.catalog.listTypes(
      {
        categoryId: query.category_id,
        thermalClass: query.thermal_class,
        q: query.q,
        isActive: true,
        onlyVisible: true,
      },
      toPage(query),
    );
    return { items: page.items.map(toEquipmentTypeDto), total: page.total };
  }

  @Get('equipment-types/:id')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Détail d’un type et de ses caractéristiques attendues (un type désactivé reste lisible)',
  })
  @ApiOkResponse({ type: EquipmentTypeDetailDto })
  type(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<EquipmentTypeDetailDto> {
    return this.catalog.typeDetail(id);
  }

  @Get('brands')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Marques proposées (suggestions à la saisie, éventuellement pour un type de produit)',
  })
  @ApiOkResponse({ type: PaginatedBrandsDto })
  async brandSuggestions(
    @Query() query: BrandQueryDto,
  ): Promise<PaginatedBrandsDto> {
    const page = await this.brands.suggest(
      { equipmentTypeId: query.equipment_type_id, q: query.q },
      toPage(query),
    );
    return { items: page.items.map(toBrandDto), total: page.total };
  }
}
