import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';
import {
  ClientTechniciansService,
  TECHNICIAN_FAVORITE,
} from './client-technicians.service.js';
import {
  ClientTechnicianCardDto,
  FavoriteTechniciansDto,
  TechnicianPhotoLinkDto,
} from './dto/client-technician.dto.js';

/** Fiche du technicien d'une demande (demi-page de R03). */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/service-requests/:id/technician')
export class RequestTechnicianController {
  constructor(private readonly technicians: ClientTechniciansService) {}

  @Get()
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary:
      'Fiche du technicien de la demande : photo, lieu de départ (ville) et distance, avis de tous ses clients, favori',
  })
  @ApiOkResponse({ type: ClientTechnicianCardDto })
  card(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ClientTechnicianCardDto> {
    return this.technicians.cardForRequest(access, id);
  }
}

/** Photo de profil d'un technicien, pour les restaurateurs qu'il a servis. */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/technician-profiles/:id/photo')
export class TechnicianPhotoController {
  constructor(private readonly technicians: ClientTechniciansService) {}

  @Get()
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Lien temporaire (5 minutes) vers la photo d’un technicien qui a servi une de ses organisations',
  })
  @ApiOkResponse({ type: TechnicianPhotoLinkDto })
  photo(@Param('id', UUID_PARAM) id: string): Promise<TechnicianPhotoLinkDto> {
    return this.technicians.photoLink(id);
  }
}

/** Techniciens favoris d'une organisation cliente, prévenus dès la première vague de ses demandes. */
@ApiTags('organisations')
@ApiBearerAuth()
@Controller('v1/organizations/:id/favorite-technicians')
export class FavoriteTechniciansController {
  constructor(private readonly technicians: ClientTechniciansService) {}

  @Get()
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({ summary: 'Techniciens favoris de l’organisation' })
  @ApiOkResponse({ type: FavoriteTechniciansDto })
  async list(
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<FavoriteTechniciansDto> {
    return {
      items: await this.technicians.favorites(access.organization.id),
    };
  }

  @Put(':technicianProfileId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(TECHNICIAN_FAVORITE)
  @ApiOperation({
    summary:
      'Ajouter un technicien aux favoris (seulement un technicien qui a servi l’organisation ; idempotent)',
  })
  @ApiNoContentResponse()
  add(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('technicianProfileId', UUID_PARAM) technicianProfileId: string,
  ): Promise<void> {
    return this.technicians.addFavorite(
      access.organization.id,
      technicianProfileId,
      auth.userId,
    );
  }

  @Delete(':technicianProfileId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(TECHNICIAN_FAVORITE)
  @ApiOperation({ summary: 'Retirer un technicien des favoris (idempotent)' })
  @ApiNoContentResponse()
  remove(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('technicianProfileId', UUID_PARAM) technicianProfileId: string,
  ): Promise<void> {
    return this.technicians.removeFavorite(
      access.organization.id,
      technicianProfileId,
      auth.userId,
    );
  }
}
