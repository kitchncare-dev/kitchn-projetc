import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { LibraryDto, LibraryNameDto } from './dto/library.dto.js';
import { LibrariesService } from './libraries.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/** Bibliothèques d'équipements (F08), rangées dans les établissements. */
@ApiTags('équipements : bibliothèques')
@ApiBearerAuth()
@Controller('v1')
export class LibrariesController {
  constructor(private readonly libraries: LibrariesService) {}

  @Get('establishments/:id/libraries')
  @RequireOrganizationPermission('equipment.read', 'establishment')
  @ApiOperation({ summary: 'Bibliothèques d’un établissement' })
  @ApiOkResponse({ type: [LibraryDto] })
  forEstablishment(@Param('id', UUID_PARAM) id: string): Promise<LibraryDto[]> {
    return this.libraries.listForEstablishment(id);
  }

  @Post('establishments/:id/libraries')
  @Idempotent()
  @RequireOrganizationPermission('library.manage', 'establishment')
  @ApiOperation({ summary: 'Créer une bibliothèque dans un établissement' })
  @ApiCreatedResponse({ type: LibraryDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: LibraryNameDto,
  ): Promise<LibraryDto> {
    return this.libraries.create(
      access.organization.id,
      id,
      body.name,
      auth.userId,
    );
  }

  @Get('organizations/:id/libraries')
  @RequireOrganizationPermission('equipment.read')
  @ApiOperation({
    summary:
      'Bibliothèques de l’organisation, dans les établissements accessibles (choix d’une destination)',
  })
  @ApiOkResponse({ type: [LibraryDto] })
  forOrganization(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<LibraryDto[]> {
    return this.libraries.listForOrganization(access, auth.userId);
  }

  @Get('libraries/:id')
  @RequireOrganizationPermission('equipment.read', 'library')
  @ApiOperation({ summary: 'Détail d’une bibliothèque' })
  @ApiOkResponse({ type: LibraryDto })
  get(@Param('id', UUID_PARAM) id: string): Promise<LibraryDto> {
    return this.libraries.get(id);
  }

  @Patch('libraries/:id')
  @RequireOrganizationPermission('library.manage', 'library')
  @ApiOperation({ summary: 'Renommer une bibliothèque' })
  @ApiOkResponse({ type: LibraryDto })
  rename(
    @Param('id', UUID_PARAM) id: string,
    @Body() body: LibraryNameDto,
  ): Promise<LibraryDto> {
    return this.libraries.rename(id, body.name);
  }
}
