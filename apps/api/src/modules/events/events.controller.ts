import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { EventStreams } from './event-streams.js';
import { EventsService } from './events.service.js';

@ApiTags('temps réel')
@ApiBearerAuth()
@Controller('v1/me/events')
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly streams: EventStreams,
  ) {}

  @Get()
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Flux SSE des changements qui concernent la personne : type et identifiant, sans aucune donnée ; fermé au bout de 4 à 5 minutes, à rouvrir',
  })
  @ApiProduces('text/event-stream')
  @ApiOkResponse({
    description:
      'Événements « ready » (flux ouvert), « ping » (maintien) et « change » : {"type":"request.changed","id":"…"}',
  })
  @ApiNoContentResponse({
    description:
      'Temps réel indisponible (en-tête X-Realtime : off éteint, redis injoignable, full instance pleine) : garder les relevés',
  })
  async stream(
    @CurrentAuth() auth: AuthContext,
    @Res() res: Response,
  ): Promise<void> {
    const refusal = await this.streams.refusal(auth.userId);
    const keys = refusal ? null : await this.events.audiencesOf(auth.userId);
    if (res.closed) return;
    if (!keys || !this.streams.open(auth.userId, keys, res))
      res
        .status(HttpStatus.NO_CONTENT)
        .set('X-Realtime', refusal ?? 'full')
        .end();
  }
}
