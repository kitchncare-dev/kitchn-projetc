import {
  ForbiddenException,
  HttpStatus,
  NotFoundException,
  PayloadTooLargeException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { HttpExceptionFilter } from './http-exception.filter.js';

describe('HttpExceptionFilter', () => {
  const filter = new HttpExceptionFilter();

  it('renvoie le message par défaut du statut', () => {
    expect(filter.toApiError(new NotFoundException())).toEqual({
      status: HttpStatus.NOT_FOUND,
      body: { detail: 'Ressource introuvable', code: 'not_found' },
    });
  });

  it('renvoie un message clair pour un fichier trop volumineux (413)', () => {
    expect(
      filter.toApiError(new PayloadTooLargeException('File too large')),
    ).toEqual({
      status: HttpStatus.PAYLOAD_TOO_LARGE,
      body: {
        detail: 'Requête ou fichier trop volumineux',
        code: 'payload_too_large',
      },
    });
  });

  it('conserve une erreur déjà au format { detail, code }', () => {
    const body = {
      detail: 'Établissement inconnu',
      code: 'establishment_not_found',
    };
    expect(filter.toApiError(new ForbiddenException(body))).toEqual({
      status: 403,
      body,
    });
  });

  it('conserve le détail par champ des erreurs de validation', () => {
    const body = {
      detail: 'Données invalides',
      code: 'validation_error',
      errors: [{ field: 'name' }],
    };
    expect(
      filter.toApiError(new UnprocessableEntityException(body)).body,
    ).toEqual(body);
  });

  it('masque le détail d’une erreur inattendue', () => {
    vi.spyOn(filter['logger'], 'error').mockImplementation(() => undefined);
    expect(
      filter.toApiError(new Error('mot de passe incorrect pour app')),
    ).toEqual({
      status: 500,
      body: { detail: 'Erreur interne', code: 'internal_error' },
    });
  });
});
