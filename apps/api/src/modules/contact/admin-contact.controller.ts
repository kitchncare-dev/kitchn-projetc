import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { toPage } from '../../core/pagination/pagination.js';
import { ContactService } from './contact.service.js';
import {
  ContactMessageDto,
  ContactMessageQueryDto,
  PaginatedContactMessagesDto,
} from './dto/contact-message.dto.js';

/** Back-office : messages reçus par la page « Nous contacter ». */
@ApiTags('administration : contact')
@ApiBearerAuth()
@Controller('v1/admin/contact-messages')
export class AdminContactController {
  constructor(private readonly contact: ContactService) {}

  @Get()
  @RequirePermission('admin:contact.read')
  @ApiOperation({
    summary: 'Messages de contact, du plus récent au plus ancien',
  })
  @ApiOkResponse({ type: PaginatedContactMessagesDto })
  async list(
    @Query() query: ContactMessageQueryDto,
  ): Promise<PaginatedContactMessagesDto> {
    const page = await this.contact.list(query.status, toPage(query));
    return {
      items: page.items.map((row) => ContactMessageDto.from(row)),
      total: page.total,
      open_count: page.openCount,
    };
  }

  @Post(':id/handle')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('admin:contact.manage')
  @ApiOperation({ summary: 'Marquer un message comme traité' })
  @ApiOkResponse({ type: ContactMessageDto })
  async handle(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentAuth() auth: AuthContext,
  ): Promise<ContactMessageDto> {
    return ContactMessageDto.from(
      await this.contact.markHandled(id, auth.userId),
    );
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('admin:contact.manage')
  @ApiOperation({ summary: 'Remettre un message dans les messages à traiter' })
  @ApiOkResponse({ type: ContactMessageDto })
  async reopen(
    @Param('id', ParseUUIDPipe) id: string,
  ): Promise<ContactMessageDto> {
    return ContactMessageDto.from(await this.contact.reopen(id));
  }
}
