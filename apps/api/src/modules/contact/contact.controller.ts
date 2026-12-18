import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiNoContentResponse,
  ApiOperation,
  ApiTags,
  ApiTooManyRequestsResponse,
} from '@nestjs/swagger';
import { Public } from '../../core/auth/public.decorator.js';
import { AuthThrottlerGuard } from '../auth/auth-throttler.guard.js';
import { ContactService } from './contact.service.js';
import { CreateContactMessageDto } from './dto/contact-message.dto.js';

/** Page publique « Nous contacter » : dépôt d'un message sans compte, limité comme la connexion. */
@ApiTags('contact')
@Controller('v1/contact-messages')
export class ContactController {
  constructor(private readonly contact: ContactService) {}

  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Post()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Envoyer un message à l’équipe (sans compte)' })
  @ApiNoContentResponse({ description: 'Message enregistré' })
  @ApiTooManyRequestsResponse({ description: 'Trop d’envois rapprochés' })
  async create(@Body() body: CreateContactMessageDto): Promise<void> {
    await this.contact.create(body);
  }
}
