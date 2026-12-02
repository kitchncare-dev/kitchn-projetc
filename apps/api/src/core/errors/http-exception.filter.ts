import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import type { Response } from 'express';

/** Format d'erreur unique de l'API (docs/architecture/api.md). */
export interface ApiError {
  detail: string;
  code: string;
  errors?: unknown;
}

const DEFAULT_ERRORS: Record<number, ApiError> = {
  [HttpStatus.BAD_REQUEST]: { detail: 'Requête invalide', code: 'bad_request' },
  [HttpStatus.UNAUTHORIZED]: {
    detail: 'Authentification requise',
    code: 'unauthorized',
  },
  [HttpStatus.FORBIDDEN]: { detail: 'Accès interdit', code: 'forbidden' },
  [HttpStatus.NOT_FOUND]: {
    detail: 'Ressource introuvable',
    code: 'not_found',
  },
  [HttpStatus.CONFLICT]: {
    detail: 'Conflit avec l’état actuel de la ressource',
    code: 'conflict',
  },
  [HttpStatus.PAYLOAD_TOO_LARGE]: {
    detail: 'Requête ou fichier trop volumineux',
    code: 'payload_too_large',
  },
  [HttpStatus.UNPROCESSABLE_ENTITY]: {
    detail: 'Données invalides',
    code: 'validation_error',
  },
  [HttpStatus.TOO_MANY_REQUESTS]: {
    detail: 'Trop de requêtes',
    code: 'too_many_requests',
  },
};

const INTERNAL_ERROR: ApiError = {
  detail: 'Erreur interne',
  code: 'internal_error',
};

/**
 * Transforme toute exception en réponse { detail, code } :
 * - une HttpException dont la réponse contient déjà detail et code est renvoyée telle quelle ;
 * - les autres HttpException reçoivent le message par défaut de leur statut ;
 * - toute autre erreur devient une 500 sans détail technique (journalisée côté serveur).
 */
@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toApiError(exception);
    response.status(status).json(body);
  }

  toApiError(exception: unknown): { status: number; body: ApiError } {
    if (!(exception instanceof HttpException)) {
      this.logger.error(
        exception instanceof Error ? exception.stack : String(exception),
      );
      return { status: HttpStatus.INTERNAL_SERVER_ERROR, body: INTERNAL_ERROR };
    }
    const status = exception.getStatus();
    const payload = exception.getResponse();
    if (isApiError(payload)) {
      return { status, body: payload };
    }
    const fallback =
      DEFAULT_ERRORS[status] ??
      (status >= 500 ? INTERNAL_ERROR : { detail: 'Erreur', code: 'error' });
    return { status, body: fallback };
  }
}

function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as ApiError).detail === 'string' &&
    typeof (value as ApiError).code === 'string'
  );
}
