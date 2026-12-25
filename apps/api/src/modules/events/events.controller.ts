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
      'Temps réel indisponible (éteint, Redis absent, instance pleine) : garder les relevés',
  })
  async stream(
    @CurrentAuth() auth: AuthContext,
    @Res() res: Response,
  ): Promise<void> {
    const keys = this.streams.accepts(auth.userId)
      ? await this.events.audiencesOf(auth.userId)
      : null;
    // Relu après l'attente : l'instance a pu se remplir, ou le navigateur partir
    if (!keys || res.closed || !this.streams.accepts(auth.userId)) {
      res.status(HttpStatus.NO_CONTENT).end();
      return;
    }
    this.streams.open(auth.userId, keys, res);
  }
}
