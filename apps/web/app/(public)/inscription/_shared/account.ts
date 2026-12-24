// Règles de forme du compte (étape « Vous »), communes aux inscriptions restaurateur et technicien.
// Elles guident la saisie ; l'API reste seule juge (RegisterDto).

import { PASSWORD_MAX_LENGTH, PASSWORD_MESSAGE, PASSWORD_MIN_LENGTH, isPasswordValid } from "@/lib/auth/password";

export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH };

export const ACCOUNT_MESSAGES = {
  first_name: "Indiquez votre prénom.",
  last_name: "Indiquez votre nom.",
  email: "Indiquez une adresse e-mail valide, par exemple nom@entreprise.fr.",
  phone: "Indiquez un numéro de téléphone valide, par exemple 06 12 34 56 78.",
  password: PASSWORD_MESSAGE,
  email_taken: "Un compte existe déjà avec cette adresse. Connectez-vous, ou utilisez une autre adresse.",
  legal_consent:
    "Cochez la case pour accepter les conditions d'utilisation et la politique de confidentialité.",
  legal_changed:
    "Les conditions d'utilisation ont été mises à jour. Rechargez la page pour lire et accepter la nouvelle version.",
} as const;

/** SIRET saisi : chiffres seulement (espaces d'un copier-coller retirés), 14 au plus. */
export const SIRET_LENGTH = 14;
export const siretInput = (value: string) => value.replace(/\D/g, "").slice(0, SIRET_LENGTH);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 .-]{6,30}$/;

/** Champ obligatoire, de longueur maximale `max`. */
export const required =
  (message: string, max = 200) =>
  (value: string) =>
    value.trim() === "" || value.trim().length > max ? message : null;

/** Champ facultatif, de longueur maximale `max`. */
export const optionalMax =
  (message: string, max = 200) =>
  (value: string) =>
    value.trim().length <= max ? null : message;

export const accountValidators = {
  first_name: required(ACCOUNT_MESSAGES.first_name, 100),
  last_name: required(ACCOUNT_MESSAGES.last_name, 100),
  email: (v: string) => (EMAIL.test(v.trim()) && v.trim().length <= 254 ? null : ACCOUNT_MESSAGES.email),
  phone: (v: string) => (v.trim() === "" || PHONE.test(v.trim()) ? null : ACCOUNT_MESSAGES.phone),
  password: (v: string) => (isPasswordValid(v) ? null : ACCOUNT_MESSAGES.password),
};

/** Compte déjà connecté (premiers pas, /bienvenue) : le formulaire commence à l'étape de l'entreprise. */
export type SignedInAccount = { first_name: string; last_name: string; email: string };
