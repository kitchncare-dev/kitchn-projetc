import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../core/auth/public.decorator.js';
import { DatabaseHealthService } from './database-health.service.js';

/**
 * Route technique de test (hors /v1, sans authentification) : l'API atteint-elle la base avec ses droits ?
 * Distincte de /health, qui ne dépend jamais de la base (CI et déploiement).
 */
@Public()
@ApiTags('technique')
@Controller()
export class DatabaseHealthController {
  constructor(private readonly databaseHealth: DatabaseHealthService) {}

  @Get('dbup')
  @ApiOperation({ summary: 'Accès de l’API à la base de données' })
  @ApiOkResponse({ schema: { example: { status: 'OK' } } })
  @ApiServiceUnavailableResponse({
    schema: {
      example: {
        detail: 'Base de données indisponible',
        code: 'database_unavailable',
      },
    },
  })
  dbup(): Promise<{ status: 'OK' }> {
    return this.databaseHealth.check();
  }
}
