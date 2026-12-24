import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Put,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import {
  AllowedWithTemporaryPassword,
  AuthenticatedOnly,
} from '../../core/auth/permissions.decorator.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import type { UploadedFileData } from '../files/files.service.js';
import { LegalService } from '../legal/legal.service.js';
import { MeDto, PhotoLinkDto, UserDto } from './dto/user.dto.js';
import { UpdateMeDto } from './dto/update-me.dto.js';
import { ProfilePhotoService } from './profile-photo.service.js';
import { UsersService } from './users.service.js';

@AuthenticatedOnly()
@ApiTags('profil')
@ApiBearerAuth()
@Controller('v1/me')
export class MeController {
  constructor(
    private readonly users: UsersService,
    private readonly legal: LegalService,
    private readonly photos: ProfilePhotoService,
  ) {}

  @AllowedWithTemporaryPassword()
  @Get()
  @ApiOperation({ summary: 'Son profil et les documents légaux à accepter' })
  @ApiOkResponse({ type: MeDto })
  async me(@CurrentAuth() auth: AuthContext): Promise<MeDto> {
    const user = await this.users.getById(auth.userId);
    const [pending, hasPhoto] = await Promise.all([
      this.legal.pendingDocumentIds(user.id),
      this.photos.hasPhoto(user.id),
    ]);
    return Object.assign(UserDto.from(user), {
      pending_legal_document_ids: pending,
      has_photo: hasPhoto,
    });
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

  @Put('photo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary:
      'Déposer ou remplacer la photo de son compte (image, vue de soi seul ; un technicien : /v1/me/technician-profile/photo)',
  })
  @ApiNoContentResponse()
  setPhoto(
    @CurrentAuth() auth: AuthContext,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<void> {
    return this.photos.set(auth.userId, file);
  }

  @Delete('photo')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Retirer la photo de son compte' })
  @ApiNoContentResponse()
  removePhoto(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.photos.remove(auth.userId);
  }

  @Get('photo')
  @ApiOperation({
    summary:
      'Lien temporaire (5 minutes) vers sa photo de profil (dossier technicien, sinon compte)',
  })
  @ApiOkResponse({ type: PhotoLinkDto })
  photo(@CurrentAuth() auth: AuthContext): Promise<PhotoLinkDto> {
    return this.photos.link(auth.userId);
  }
}
