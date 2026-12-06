import {
  type CallHandler,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  Logger,
  type NestInterceptor,
} from '@nestjs/common';
import { HTTP_CODE_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { catchError, from, mergeMap, type Observable, of } from 'rxjs';
import type { AuthenticatedRequest } from '../auth/auth-context.js';
import {
  type FingerprintFile,
  IDEMPOTENCY_KEY_HEADER,
  IDEMPOTENT_REPLAYED_HEADER,
  parseIdempotencyKey,
  requestFingerprint,
} from './idempotency.js';
import { IdempotencyService } from './idempotency.service.js';

type IdempotentHttpRequest = AuthenticatedRequest & { file?: FingerprintFile };

/**
 * Applique l'en-tête facultatif Idempotency-Key sur une route déclarée @Idempotent() :
 * - sans en-tête, la route se comporte normalement ;
 * - première requête : exécutée, puis sa réponse réussie (2xx) est enregistrée ;
 * - même clé et même requête : réponse enregistrée rejouée (en-tête Idempotent-Replayed), sans nouvel effet ;
 * - échec : la clé est libérée, une nouvelle tentative avec la même clé refait la requête.
 * Placé après les gardes (l'utilisateur est connu, RLS posée) et, sur une route d'envoi de fichier, après
 * FileInterceptor : l'empreinte couvre alors le contenu du fichier.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  private readonly logger = new Logger(IdempotencyInterceptor.name);

  constructor(
    private readonly keys: IdempotencyService,
    private readonly reflector: Reflector,
  ) {}

  async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    const http = context.switchToHttp();
    const request = http.getRequest<IdempotentHttpRequest>();
    const received = request.headers[IDEMPOTENCY_KEY_HEADER];
    if (received === undefined) return next.handle();

    const key = parseIdempotencyKey(received);
    if (!request.auth) {
      // Erreur de développement : une clé est propre à un utilisateur, @Idempotent() exige une route authentifiée.
      throw new Error('@Idempotent() utilisé sur une route publique.');
    }
    const method = request.method.toUpperCase();
    const path = request.originalUrl.split('?')[0];
    const claim = await this.keys.claim({
      userId: request.auth.userId,
      key,
      method,
      path,
      hash: requestFingerprint({
        method,
        path,
        query: request.query,
        body: request.body,
        file: request.file,
      }),
    });

    if (claim.kind === 'replay') {
      http
        .getResponse<Response>()
        .setHeader(IDEMPOTENT_REPLAYED_HEADER, 'true');
      return of(claim.body);
    }

    const status =
      this.reflector.get<number | undefined>(
        HTTP_CODE_METADATA,
        context.getHandler(),
      ) ?? (method === 'POST' ? HttpStatus.CREATED : HttpStatus.OK);
    return next.handle().pipe(
      mergeMap((body) =>
        from(
          this.keys.complete(claim.id, status, body).then(
            () => body,
            (error: unknown) => {
              // L'opération a eu lieu : on répond quand même. Sans réponse enregistrée, une nouvelle tentative
              // après expiration du verrou referait l'opération (limite connue, journalisée).
              this.logger.error(
                `Réponse non enregistrée pour la clé ${claim.id}`,
                error instanceof Error ? error.stack : String(error),
              );
              return body;
            },
          ),
        ),
      ),
      catchError((error: unknown) =>
        from(
          this.keys.release(claim.id).then(
            () => {
              throw error;
            },
            (releaseError: unknown) => {
              this.logger.error(
                `Clé ${claim.id} non libérée après un échec`,
                releaseError instanceof Error
                  ? releaseError.stack
                  : String(releaseError),
              );
              throw error;
            },
          ),
        ),
      ),
    );
  }
}
