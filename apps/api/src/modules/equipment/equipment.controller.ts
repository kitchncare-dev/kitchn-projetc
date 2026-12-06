import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import {
  PaginationQueryDto,
  toPage,
} from '../../core/pagination/pagination.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import {
  CreateEquipmentBatchDto,
  CreateEquipmentDto,
  EquipmentDto,
  EquipmentQueryDto,
  MoveEquipmentDto,
  PaginatedEquipmentDto,
  PaginatedEquipmentEventsDto,
  UpdateEquipmentDto,
} from './dto/equipment.dto.js';
import { EQUIPMENT_MANAGE, EquipmentService } from './equipment.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/**
 * Équipements (F08). Lecture : equipment.read ; écriture : equipment.manage (propriétaires par défaut, ou membres
 * à qui un propriétaire l'a délégué). Toujours limité aux établissements accessibles à l'utilisateur.
 */
@ApiTags('équipements')
@ApiBearerAuth()
@Controller('v1')
export class EquipmentController {
  constructor(private readonly equipment: EquipmentService) {}

  @Post('libraries/:id/equipment')
  @Idempotent()
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'library')
  @ApiOperation({
    summary:
      'Ajouter un équipement (type du catalogue ou saisi, marque de la liste ou saisie)',
  })
  @ApiCreatedResponse({ type: EquipmentDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) libraryId: string,
    @Body() body: CreateEquipmentDto,
  ): Promise<EquipmentDto> {
    return this.equipment.create(access, libraryId, body, auth.userId);
  }

  @Post('libraries/:id/equipment/batch')
  @Idempotent()
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'library')
  @ApiOperation({
    summary:
      'Ajouter plusieurs appareils identiques (quantité) : champs communs + ce qui diffère pour chacun',
  })
  @ApiCreatedResponse({ type: [EquipmentDto] })
  createBatch(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) libraryId: string,
    @Body() body: CreateEquipmentBatchDto,
  ): Promise<EquipmentDto[]> {
    return this.equipment.createBatch(access, libraryId, body, auth.userId);
  }

  @Get('organizations/:id/equipment')
  @RequireOrganizationPermission('equipment.read')
  @ApiOperation({
    summary:
      'Rechercher les équipements (établissement, bibliothèque, Chaud / Froid, catégorie, type, marque, garantie, texte)',
  })
  @ApiOkResponse({ type: PaginatedEquipmentDto })
  list(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: EquipmentQueryDto,
  ): Promise<PaginatedEquipmentDto> {
    return this.equipment.list(access, auth.userId, query, toPage(query));
  }

  @Get('equipment/:id')
  @RequireOrganizationPermission('equipment.read', 'equipment')
  @ApiOperation({ summary: 'Fiche d’un équipement' })
  @ApiOkResponse({ type: EquipmentDto })
  get(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<EquipmentDto> {
    return this.equipment.get(access, id);
  }

  @Patch('equipment/:id')
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment')
  @ApiOperation({
    summary:
      'Modifier une fiche (champs fournis seulement ; version obligatoire, 409 si la fiche a changé)',
  })
  @ApiOkResponse({ type: EquipmentDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: UpdateEquipmentDto,
  ): Promise<EquipmentDto> {
    return this.equipment.update(access, id, body, auth.userId);
  }

  @Post('equipment/:id/move')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment')
  @ApiOperation({
    summary:
      'Déplacer vers une autre bibliothèque de l’organisation (autre site possible), tracé et audité',
  })
  @ApiOkResponse({ type: EquipmentDto })
  move(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: MoveEquipmentDto,
  ): Promise<EquipmentDto> {
    return this.equipment.move(
      access,
      id,
      body.library_id,
      body.version,
      auth.userId,
    );
  }

  @Post('equipment/:id/archive')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment')
  @ApiOperation({
    summary: 'Archiver un équipement (historique et documents conservés)',
  })
  @ApiOkResponse({ type: EquipmentDto })
  archive(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<EquipmentDto> {
    return this.equipment.archive(access, id, auth.userId);
  }

  @Post('equipment/:id/restore')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment')
  @ApiOperation({ summary: 'Restaurer un équipement archivé' })
  @ApiOkResponse({ type: EquipmentDto })
  restore(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<EquipmentDto> {
    return this.equipment.restore(access, id, auth.userId);
  }

  @Get('equipment/:id/events')
  @RequireOrganizationPermission('equipment.read', 'equipment')
  @ApiOperation({
    summary:
      'Historique d’un équipement (création, modifications, déplacements, archivage, documents)',
  })
  @ApiOkResponse({ type: PaginatedEquipmentEventsDto })
  events(
    @Param('id', UUID_PARAM) id: string,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedEquipmentEventsDto> {
    return this.equipment.events(id, toPage(query));
  }
}
