import { applyDecorators } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsString, Length, ValidateBy } from 'class-validator';

// Règles communes aux identifiants (2026-12-10, décision du propriétaire) : adresse e-mail sans distinction de casse,
// mot de passe de 8 caractères au moins avec un chiffre, une majuscule et un caractère spécial.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Adresse e-mail sans espaces autour et en minuscules : « Jean@Gmail.com » et « jean@gmail.com » sont le même compte. */
export const NormalizeEmail = () =>
  Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  );

/** Ce qui manque à un mot de passe (vide : conforme), hors longueur. */
export function missingPasswordRules(password: string): string[] {
  const missing: string[] = [];
  if (!/\p{N}/u.test(password)) missing.push('un chiffre');
  if (!/\p{Lu}/u.test(password)) missing.push('une majuscule');
  if (!/[^\p{L}\p{N}\s]/u.test(password)) missing.push('un caractère spécial');
  return missing;
}

function list(items: string[]): string {
  return items.length < 2
    ? items.join('')
    : `${items.slice(0, -1).join(', ')} et ${items[items.length - 1]}`;
}

/** Nouveau mot de passe : longueur, puis au moins un chiffre, une majuscule et un caractère spécial. */
export const IsStrongPassword = () =>
  applyDecorators(
    IsString(),
    Length(PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH),
    ValidateBy({
      name: 'isStrongPassword',
      validator: {
        validate: (value: unknown) =>
          typeof value === 'string' && missingPasswordRules(value).length === 0,
        defaultMessage: (args) =>
          `Le mot de passe doit contenir au moins ${list(
            missingPasswordRules(
              typeof args?.value === 'string' ? args.value : '',
            ),
          )}`,
      },
    }),
  );
