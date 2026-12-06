import { applyDecorators, UseInterceptors } from '@nestjs/common';
import { ApiHeader } from '@nestjs/swagger';
import { IdempotencyInterceptor } from './idempotency.interceptor.js';

/**
 * Route qui accepte l'en-tête facultatif Idempotency-Key (docs/architecture/api.md) : même clé et même requête =
 * même réponse, sans nouvel effet. Route authentifiée uniquement.
 * Sur une route d'envoi de fichier, placer @Idempotent() AU-DESSUS de @UseInterceptors(FileInterceptor(...)) :
 * le fichier est alors lu avant le calcul de l'empreinte.
 */
export function Idempotent(): MethodDecorator {
  return applyDecorators(
    UseInterceptors(IdempotencyInterceptor),
    ApiHeader({
      name: 'Idempotency-Key',
      required: false,
      description:
        'Clé unique par opération (UUID conseillé, 1 à 255 caractères parmi lettres, chiffres, . _ : -). ' +
        'Rejouée avec la même requête : réponse enregistrée renvoyée (en-tête Idempotent-Replayed), sans nouvel effet. ' +
        'Avec une autre requête : 422. Requête encore en cours : 409. Conservée 8 jours.',
    }),
  );
}
