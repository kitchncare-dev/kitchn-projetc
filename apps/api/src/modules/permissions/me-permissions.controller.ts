import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { MyPermissionsDto } from './dto/my-permissions.dto.js';
import { PermissionsService } from './permissions.service.js';

@AuthenticatedOnly()
@ApiTags('profil')
@ApiBearerAuth()
@Controller('v1/me/permissions')
export class MePermissionsController {
  constructor(private readonly permissions: PermissionsService) {}

  @Get()
  @ApiOperation({ summary: 'Ses rôles et permissions effectives' })
  @ApiOkResponse({ type: MyPermissionsDto })
  async myPermissions(
    @CurrentAuth() auth: AuthContext,
  ): Promise<MyPermissionsDto> {
    return {
      platform: await this.permissions.getEffectiveForUser(auth.userId),
      organizations: [],
    };
  }
}
