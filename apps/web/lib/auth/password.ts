// Règle du mot de passe, identique à celle de l'API (credentials.ts : RegisterDto, ConfirmPasswordResetDto,
// ChangePasswordDto) : 8 à 128 caractères, dont un chiffre, une majuscule et un caractère spécial.
// Elle guide la saisie ; l'API reste seule juge.
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;

/** Aide affichée sous le champ. */
export const PASSWORD_HINT = `${PASSWORD_MIN_LENGTH} caractères au moins, dont un chiffre, une majuscule et un caractère spécial.`;

/** Message d'erreur quand la règle n'est pas respectée. */
export const PASSWORD_MESSAGE = `Choisissez un mot de passe de ${PASSWORD_MIN_LENGTH} caractères au moins, avec un chiffre, une majuscule et un caractère spécial (par exemple ! ou ?).`;

/** Vrai si le mot de passe respecte la règle. */
export function isPasswordValid(value: string): boolean {
  const length = Array.from(value).length;
  return (
    length >= PASSWORD_MIN_LENGTH &&
    length <= PASSWORD_MAX_LENGTH &&
    /\p{N}/u.test(value) &&
    /\p{Lu}/u.test(value) &&
    /[^\p{L}\p{N}\s]/u.test(value)
  );
}
