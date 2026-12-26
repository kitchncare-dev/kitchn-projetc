import {
  HttpStatus,
  INestApplication,
  UnprocessableEntityException,
  ValidationPipe,
} from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { HttpExceptionFilter } from './core/errors/http-exception.filter.js';
import { frenchValidationMessage } from './core/errors/validation-messages.js';
import { API_VERSION } from './health/health.controller.js';

/** Réglages communs à l'application et aux tests e2e. */
export function configureApp(app: INestApplication): void {
  (app as NestExpressApplication).disable('x-powered-by');
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Strict-Transport-Security': 'max-age=31536000',
      // Données personnelles : aucune copie dans un cache ; une route peut choisir une autre valeur
      'Cache-Control': 'no-store',
    });
    next();
  });
  app.useGlobalFilters(new HttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      errorHttpStatusCode: HttpStatus.UNPROCESSABLE_ENTITY,
      exceptionFactory: (errors) =>
        new UnprocessableEntityException({
          detail: 'Données invalides',
          code: 'validation_error',
          errors: errors.map((error) => ({
            field: error.property,
            messages: Object.values(error.constraints ?? {}).map((message) =>
              frenchValidationMessage(error.property, message),
            ),
          })),
        }),
    }),
  );

  // Contrat OpenAPI : /docs (interface) et /openapi.json. Désactivé en production.
  if (process.env.ENV !== 'prod') {
    const config = new DocumentBuilder()
      .setTitle('API Marketplace CHR')
      .setDescription('API métier : restaurateurs, techniciens, administration')
      .setVersion(API_VERSION)
      .addBearerAuth()
      // Jeton de synchronisation des pièces (F31), accepté par la seule route POST /v1/spare-parts/sync
      .addBearerAuth(
        { type: 'http', scheme: 'bearer', description: 'Jeton kitchn_sp_…' },
        'sync-token',
      )
      .build();
    SwaggerModule.setup(
      'docs',
      app,
      () => SwaggerModule.createDocument(app, config),
      {
        jsonDocumentUrl: 'openapi.json',
      },
    );
  }
}
