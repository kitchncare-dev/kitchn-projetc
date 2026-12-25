import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiNoContentResponse,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { Announces } from '../../core/events/announces.decorator.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import {
  MediaDownloadQueryDto,
  PrepareVideoDto,
  VideoUploadDto,
} from '../files/dto/video.dto.js';
import type { UploadedFileData } from '../files/files.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { RequestDownloadLinkDto } from '../requests/dto/service-request.dto.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';
import {
  ConversationDto,
  ConversationQueryDto,
  MessageDto,
  SendMessageDto,
  UnreadMessagesDto,
} from './dto/message.dto.js';
import { MESSAGE_SEND, MessagesService } from './messages.service.js';

/**
 * Conversation d'une demande vue par le restaurateur (F22) : toute l'équipe qui voit la demande lit et écrit,
 * dès l'acceptation par un technicien, et toujours après la clôture (questions au technicien).
 */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/service-requests/:id/messages')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get()
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary:
      'Conversation avec le technicien : messages (300 plus récents), ouverte ou en lecture seule',
  })
  @ApiOkResponse({ type: ConversationDto })
  list(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Query() query: ConversationQueryDto,
  ): Promise<ConversationDto> {
    return this.messages.forRequest(access, id, auth.userId, query.after);
  }

  @Get('unread-count')
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary: 'Nombre de messages non lus, sans lire la conversation',
  })
  @ApiOkResponse({ type: UnreadMessagesDto })
  unreadCount(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<UnreadMessagesDto> {
    return this.messages.unreadForRequest(id, auth.userId);
  }

  @Post()
  @Announces('conversation')
  @Idempotent()
  @RequireOrganizationPermission(MESSAGE_SEND, 'service_request')
  // Garde d'accès d'abord, puis lecture de la photo en mémoire, limitée à 10 Mo ; un envoi JSON (texte seul)
  // passe sans être lu par l'intercepteur
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1 },
    }),
  )
  @ApiConsumes('application/json', 'multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: {
        body: {
          type: 'string',
          maxLength: 2000,
          description: 'Texte du message ; facultatif avec une photo',
        },
        file: {
          type: 'string',
          format: 'binary',
          description: 'Photo : JPEG, PNG, WebP ou HEIC, 10 Mo au plus',
        },
      },
    },
  })
  @ApiOperation({
    summary:
      'Écrire au technicien affecté : texte (2 000 caractères), photo, ou les deux ; jamais modifié ensuite',
  })
  @ApiCreatedResponse({ type: MessageDto })
  send(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: SendMessageDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<MessageDto> {
    return this.messages.sendAsCustomer(id, auth.userId, body.body, file);
  }

  @Post('read')
  @Announces('nothing')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary:
      'Conversation lue (messagerie ouverte à l’écran) : les messages reçus jusqu’ici ne comptent plus comme non lus',
  })
  @ApiNoContentResponse()
  async markRead(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<void> {
    await this.messages.markReadForRequest(access, id, auth.userId);
  }

  @Get(':messageId/photo')
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary: 'Lien temporaire (5 minutes) vers la photo d’un message',
  })
  @ApiOkResponse({ type: RequestDownloadLinkDto })
  photo(
    @Param('id', UUID_PARAM) id: string,
    @Param('messageId', UUID_PARAM) messageId: string,
    @Query() query: MediaDownloadQueryDto,
  ): Promise<RequestDownloadLinkDto> {
    return this.messages.photoLink(
      { serviceRequestId: id },
      messageId,
      query.variant,
    );
  }

  @Post('videos')
  @Announces('nothing')
  @Idempotent()
  @RequireOrganizationPermission(MESSAGE_SEND, 'service_request')
  @ApiOperation({
    summary:
      'Préparer l’envoi d’une vidéo (45 s, 500 Mo au plus) : session de dépôt direct au stockage (ADR 0026)',
  })
  @ApiCreatedResponse({ type: VideoUploadDto })
  prepareVideo(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: PrepareVideoDto,
  ): Promise<VideoUploadDto> {
    return this.messages.prepareVideoAsCustomer(id, auth.userId, body);
  }

  @Post('videos/:fileId/complete')
  @Announces('conversation')
  @Idempotent()
  @RequireOrganizationPermission(MESSAGE_SEND, 'service_request')
  @ApiOperation({
    summary:
      'Fin d’envoi d’une vidéo : le message est créé (texte facultatif), la vidéo est convertie en quelques minutes',
  })
  @ApiCreatedResponse({ type: MessageDto })
  sendVideo(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Param('fileId', UUID_PARAM) fileId: string,
    @Body() body: SendMessageDto,
  ): Promise<MessageDto> {
    return this.messages.sendVideoAsCustomer(
      id,
      auth.userId,
      fileId,
      body.body,
    );
  }
}
