import { Controller, Get } from '@nestjs/common';
import { ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Public } from '../core/auth/public.decorator.js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/** Version de l'API : champ « version » de apps/api/package.json (présent dans l'image). */
export const API_VERSION: string = (
  JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
    version: string;
  }
).version;

/**
 * Routes techniques (F00), hors préfixe /v1 et sans authentification.
 * /health est utilisée par la CI et le déploiement : sa réponse ne change jamais.
 */
@Public()
@ApiTags('technique')
@Controller()
export class HealthController {
  @Get('health')
  @ApiOperation({ summary: 'Santé de l’API (CI et déploiement)' })
  @ApiOkResponse({ schema: { example: { status: 'OK' } } })
  health(): { status: 'OK' } {
    return { status: 'OK' };
  }

  @Get('version')
  @ApiOperation({ summary: 'Version de l’API' })
  @ApiOkResponse({ schema: { example: { version: '1.0.0' } } })
  version(): { version: string } {
    return { version: API_VERSION };
  }
}
