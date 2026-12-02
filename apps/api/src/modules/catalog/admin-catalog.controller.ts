import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { toPage } from '../../core/pagination/pagination.js';
import {
  AttributeDefinitionsService,
  toAttributeDefinitionDto,
} from './attribute-definitions.service.js';
import {
  CatalogService,
  toCategoryDto,
  toEquipmentTypeDto,
} from './catalog.service.js';
import {
  AdminEquipmentTypeQueryDto,
  AttributeDefinitionDto,
  CategoryDto,
  CreateAttributeDefinitionDto,
  CreateCategoryDto,
  CreateEquipmentTypeDto,
  EquipmentTypeDetailDto,
  EquipmentTypeDto,
  PaginatedEquipmentTypesDto,
  SetTypeAttributesDto,
  UpdateAttributeDefinitionDto,
  UpdateCategoryDto,
  UpdateEquipmentTypeDto,
} from './dto/catalog.dto.js';

const MANAGE = 'admin:catalog.manage';
const UUID = new ParseUUIDPipe();

/** Back-office du catalogue (F07) : tout est audité ; on désactive, on ne supprime jamais. */
@ApiTags('administration : catalogue')
@ApiBearerAuth()
@Controller('v1/admin/catalog')
export class AdminCatalogController {
  constructor(
    private readonly catalog: CatalogService,
    private readonly attributes: AttributeDefinitionsService,
  ) {}

  @Get('categories')
  @RequirePermission(MANAGE)
  @ApiOperation({ summary: 'Toutes les catégories, désactivées comprises' })
  @ApiOkResponse({ type: [CategoryDto] })
  async categories(): Promise<CategoryDto[]> {
    return (await this.catalog.listCategories()).map(toCategoryDto);
  }

  @Post('categories')
  @RequirePermission(MANAGE)
  @ApiOperation({
    summary:
      'Créer une sous-catégorie (classe thermique héritée du parent ; racines Chaud et Froid fixes)',
  })
  @ApiCreatedResponse({ type: CategoryDto })
  async createCategory(@Body() body: CreateCategoryDto): Promise<CategoryDto> {
    return toCategoryDto(await this.catalog.createCategory(body));
  }

  @Patch('categories/:id')
  @RequirePermission(MANAGE)
  @ApiOperation({
    summary: 'Renommer, ordonner, désactiver ou réactiver une sous-catégorie',
  })
  @ApiOkResponse({ type: CategoryDto })
  async updateCategory(
    @Param('id', UUID) id: string,
    @Body() body: UpdateCategoryDto,
  ): Promise<CategoryDto> {
    return toCategoryDto(await this.catalog.updateCategory(id, body));
  }

  @Get('equipment-types')
  @RequirePermission(MANAGE)
  @ApiOperation({
    summary: 'Tous les types d’équipements, désactivés compris',
  })
  @ApiOkResponse({ type: PaginatedEquipmentTypesDto })
  async types(
    @Query() query: AdminEquipmentTypeQueryDto,
  ): Promise<PaginatedEquipmentTypesDto> {
    const page = await this.catalog.listTypes(
      {
        categoryId: query.category_id,
        thermalClass: query.thermal_class,
        q: query.q,
        isActive: query.is_active,
      },
      toPage(query),
    );
    return { items: page.items.map(toEquipmentTypeDto), total: page.total };
  }

  @Post('equipment-types')
  @RequirePermission(MANAGE)
  @ApiOperation({ summary: 'Créer un type d’équipement' })
  @ApiCreatedResponse({ type: EquipmentTypeDto })
  async createType(
    @Body() body: CreateEquipmentTypeDto,
  ): Promise<EquipmentTypeDto> {
    return toEquipmentTypeDto(await this.catalog.createType(body));
  }

  @Patch('equipment-types/:id')
  @RequirePermission(MANAGE)
  @ApiOperation({
    summary:
      'Modifier, déplacer (même classe thermique), désactiver ou réactiver un type',
  })
  @ApiOkResponse({ type: EquipmentTypeDto })
  async updateType(
    @Param('id', UUID) id: string,
    @Body() body: UpdateEquipmentTypeDto,
  ): Promise<EquipmentTypeDto> {
    return toEquipmentTypeDto(await this.catalog.updateType(id, body));
  }

  @Put('equipment-types/:id/attributes')
  @RequirePermission(MANAGE)
  @ApiOperation({
    summary:
      'Définir les caractéristiques d’un type (ensemble complet : obligation, ordre)',
  })
  @ApiOkResponse({ type: EquipmentTypeDetailDto })
  setTypeAttributes(
    @Param('id', UUID) id: string,
    @Body() body: SetTypeAttributesDto,
  ): Promise<EquipmentTypeDetailDto> {
    return this.catalog.setTypeAttributes(id, body);
  }

  @Get('attribute-definitions')
  @RequirePermission(MANAGE)
  @ApiOperation({ summary: 'Lister les caractéristiques dynamiques' })
  @ApiOkResponse({ type: [AttributeDefinitionDto] })
  async attributeDefinitions(): Promise<AttributeDefinitionDto[]> {
    return (await this.attributes.list()).map(toAttributeDefinitionDto);
  }

  @Post('attribute-definitions')
  @RequirePermission(MANAGE)
  @ApiOperation({
    summary: 'Créer une caractéristique (puissance, capacité…)',
  })
  @ApiCreatedResponse({ type: AttributeDefinitionDto })
  async createAttributeDefinition(
    @Body() body: CreateAttributeDefinitionDto,
  ): Promise<AttributeDefinitionDto> {
    return toAttributeDefinitionDto(await this.attributes.create(body));
  }

  @Patch('attribute-definitions/:id')
  @RequirePermission(MANAGE)
  @ApiOperation({
    summary:
      'Modifier le libellé, l’unité ou les valeurs permises (code et type de valeur fixes)',
  })
  @ApiOkResponse({ type: AttributeDefinitionDto })
  async updateAttributeDefinition(
    @Param('id', UUID) id: string,
    @Body() body: UpdateAttributeDefinitionDto,
  ): Promise<AttributeDefinitionDto> {
    return toAttributeDefinitionDto(await this.attributes.update(id, body));
  }
}
