// Champs du formulaire d'inscription restaurateur, leur étape et le message affiché
// quand l'API les refuse (422). Les noms sont ceux de l'API, sauf `establishment_name` et `establishment_kind`.

import { PASSWORD_MESSAGE } from "@/lib/auth/password";

export type SignupStep = 1 | 2 | 3;

export const STEP_OF_FIELD = {
  first_name: 1,
  last_name: 1,
  email: 1,
  phone: 1,
  password: 1,
  legal_name: 2,
  trade_name: 2,
  siret: 2,
  establishment_name: 3,
  establishment_kind: 3,
  address_line1: 3,
  address_line2: 3,
  postal_code: 3,
  city: 3,
  access_instructions: 3,
  accepted_legal_document_ids: 3,
} as const satisfies Record<string, SignupStep>;

export type SignupField = keyof typeof STEP_OF_FIELD;

export { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "../_shared/account";

export const FIELD_MESSAGES: Record<SignupField, string> = {
  first_name: "Indiquez votre prénom.",
  last_name: "Indiquez votre nom.",
  email: "Indiquez une adresse e-mail valide, par exemple nom@restaurant.fr.",
  phone: "Indiquez un numéro de téléphone valide, par exemple 06 12 34 56 78.",
  password: PASSWORD_MESSAGE,
  legal_name: "Indiquez la raison sociale de votre entreprise.",
  trade_name: "Le nom commercial ne peut pas dépasser 200 caractères.",
  siret: "Le SIRET compte 14 chiffres.",
  establishment_name: "Indiquez le nom de l'établissement.",
  establishment_kind: "Choisissez le type de lieu : restaurant, cantine, dark kitchen…",
  address_line1: "Indiquez l'adresse de l'établissement.",
  address_line2: "Le complément d'adresse ne peut pas dépasser 200 caractères.",
  postal_code: "Indiquez un code postal à 5 chiffres.",
  city: "Indiquez la ville.",
  access_instructions: "Les consignes d'accès ne peuvent pas dépasser 1 000 caractères.",
  accepted_legal_document_ids:
    "Cochez la case pour accepter les conditions d'utilisation et la politique de confidentialité.",
};
