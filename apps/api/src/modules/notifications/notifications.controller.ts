import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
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
import { toPage } from '../../core/pagination/pagination.js';
import { UUID_PARAM } from '../organizations/require-organization-permission.decorator.js';
import {
  DeleteNotificationsQueryDto,
  NotificationDto,
  NotificationsQueryDto,
  PaginatedNotificationsDto,
  UnreadCountDto,
} from './dto/notification.dto.js';
import { NotificationsService } from './notifications.service.js';

/** Centre de notifications du compte connecté (F12). */
@ApiTags('notifications')
@ApiBearerAuth()
@Controller('v1/me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Ses notifications, les plus récentes d’abord (non lues seules en option)',
  })
  @ApiOkResponse({ type: PaginatedNotificationsDto })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query() query: NotificationsQueryDto,
  ): Promise<PaginatedNotificationsDto> {
    return this.notifications.list(
      auth.userId,
      query.unread_only ?? false,
      toPage(query),
    );
  }

  @Get('unread-count')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Nombre de notifications non lues (pastille)' })
  @ApiOkResponse({ type: UnreadCountDto })
  async unreadCount(@CurrentAuth() auth: AuthContext): Promise<UnreadCountDto> {
    return { unread_count: await this.notifications.unreadCount(auth.userId) };
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Tout marquer comme lu' })
  @ApiOkResponse({ type: UnreadCountDto })
  async readAll(@CurrentAuth() auth: AuthContext): Promise<UnreadCountDto> {
    await this.notifications.markAllRead(auth.userId);
    return { unread_count: 0 };
  }

  @Delete()
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Supprimer toutes ses notifications (ou les lues seulement) ; effacées de la base 2 jours après',
  })
  @ApiOkResponse({ type: UnreadCountDto })
  async removeAll(
    @CurrentAuth() auth: AuthContext,
    @Query() query: DeleteNotificationsQueryDto,
  ): Promise<UnreadCountDto> {
    await this.notifications.removeAll(auth.userId, query.read_only ?? false);
    return { unread_count: await this.notifications.unreadCount(auth.userId) };
  }

  @Delete(':notificationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Supprimer une notification : masquée aussitôt, effacée de la base 2 jours après',
  })
  @ApiNoContentResponse()
  remove(
    @CurrentAuth() auth: AuthContext,
    @Param('notificationId', UUID_PARAM) notificationId: string,
  ): Promise<void> {
    return this.notifications.remove(auth.userId, notificationId);
  }

  @Post(':notificationId/read')
  @HttpCode(HttpStatus.OK)
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Marquer une notification comme lue' })
  @ApiOkResponse({ type: NotificationDto })
  read(
    @CurrentAuth() auth: AuthContext,
    @Param('notificationId', UUID_PARAM) notificationId: string,
  ): Promise<NotificationDto> {
    return this.notifications.markRead(auth.userId, notificationId);
  }
}
