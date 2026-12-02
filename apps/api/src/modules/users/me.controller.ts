import { Body, Controller, Get, Patch } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { LegalService } from '../legal/legal.service.js';
import { MyPermissionsDto } from '../permissions/dto/my-permissions.dto.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { MeDto, UserDto } from './dto/user.dto.js';
import { UpdateMeDto } from './dto/update-me.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('profil')
@ApiBearerAuth()
@Controller('v1/me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly legal: LegalService,
    private readonly permissions: PermissionsService,
  ) {}

  @Get()
  @ApiOperation({ summary: 'Son profil et les documents légaux à accepter' })
  @ApiOkResponse({ type: MeDto })
  async me(@CurrentAuth() auth: AuthContext): Promise<MeDto> {
    const user = await this.users.getById(auth.userId);
    return Object.assign(UserDto.from(user), {
      pending_legal_document_ids: await this.legal.pendingDocumentIds(user.id),
    });
  }

  @Get('permissions')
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

  @Patch()
  @ApiOperation({ summary: 'Modifier son profil' })
  @ApiOkResponse({ type: UserDto })
  async update(
    @CurrentAuth() auth: AuthContext,
    @Body() body: UpdateMeDto,
  ): Promise<UserDto> {
    const user = await this.users.updateProfile(auth.userId, {
      firstName: body.first_name,
      lastName: body.last_name,
      phone: body.phone,
    });
    return UserDto.from(user);
  }
}
