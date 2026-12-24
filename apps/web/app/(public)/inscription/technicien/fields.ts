// Champs du formulaire d'inscription technicien, leur étape et le message affiché
// quand l'API les refuse (422). Les noms sont ceux de l'API (RegisterDto, RegisterIndependentTechnicianDto).

import {
  ACCOUNT_MESSAGES,
  accountValidators,
  optionalMax,
  required,
} from "../_shared/account";

/** Étapes 1 et 2 : formulaire ; étape 3 : justificatifs, une fois le compte et le dossier créés. */
export type TechnicianStep = 1 | 2;

export const TECHNICIAN_STEPS = [
  "Vous",
  "Votre entreprise",
  "Vos justificatifs",
];

export const STEP_OF_FIELD = {
  first_name: 1,
  last_name: 1,
  email: 1,
  phone: 1,
  password: 1,
  legal_name: 2,
  trade_name: 2,
  siret: 2,
  address_line1: 2,
  address_line2: 2,
  postal_code: 2,
  city: 2,
  bio: 2,
  accepted_legal_document_ids: 2,
} as const satisfies Record<string, TechnicianStep>;

export type TechnicianField = keyof typeof STEP_OF_FIELD;
export type TechnicianValues = Record<
  Exclude<TechnicianField, "accepted_legal_document_ids">,
  string
>;

export const BIO_MAX_LENGTH = 2000;

/** Structure de l'organisation technicienne (R14) : un indépendant travaille seul ; une société ou un CHR ont une équipe. */
export const STRUCTURES = [
  {
    value: "INDEPENDENT",
    label: "Indépendant",
    help: "Vous intervenez seul, sous votre SIRET.",
  },
  {
    value: "COMPANY",
    label: "Société de réparation",
    help: "Vous ajoutez ensuite vos techniciens, chacun avec son compte.",
  },
  {
    value: "CHR",
    label: "Service technique d’un CHR",
    help: "L’équipe technique d’un hôtel, d’un restaurant ou d’un groupe, qui prend aussi des missions.",
  },
] as const;
export type Structure = (typeof STRUCTURES)[number]["value"];
export const isStructure = (value: string): value is Structure =>
  STRUCTURES.some((structure) => structure.value === value);

export const FIELD_MESSAGES: Record<TechnicianField, string> = {
  first_name: ACCOUNT_MESSAGES.first_name,
  last_name: ACCOUNT_MESSAGES.last_name,
  email: ACCOUNT_MESSAGES.email,
  phone: ACCOUNT_MESSAGES.phone,
  password: ACCOUNT_MESSAGES.password,
  legal_name:
    "Indiquez la raison sociale ; pour une entreprise individuelle, vos prénom et nom.",
  trade_name: "Le nom commercial ne peut pas dépasser 200 caractères.",
  siret:
    "Ce SIRET n’est pas valide : vérifiez les 14 chiffres, sur votre avis de situation INSEE ou votre Kbis.",
  address_line1: "Indiquez l’adresse de votre entreprise.",
  address_line2: "Le complément d’adresse ne peut pas dépasser 200 caractères.",
  postal_code: "Indiquez un code postal à 5 chiffres.",
  city: "Indiquez la ville.",
  bio: `La présentation ne peut pas dépasser ${BIO_MAX_LENGTH} caractères.`,
  accepted_legal_document_ids: ACCOUNT_MESSAGES.legal_consent,
};

/**
 * Contrôle de forme du SIRET (14 chiffres, clé de Luhn, cas de La Poste), copie de celui de l'API
 * (`apps/api/src/modules/technicians/siret.ts`) pour signaler une faute de frappe avant l'envoi.
 * L'API refait le contrôle (`invalid_siret`) ; l'existence de l'entreprise est vérifiée par l'administration.
 */
export function isValidSiret(value: string): boolean {
  if (!/^\d{14}$/.test(value)) return false;
  const digits = Array.from({ length: 14 }, (_, index) => Number(value[index]));
  if (value.startsWith("356000000") && value !== "35600000000048") {
    return digits.reduce((sum, digit) => sum + digit, 0) % 5 === 0;
  }
  const sum = digits.reduce((total, digit, index) => {
    if (index % 2 === 0) {
      const doubled = digit * 2;
      return total + (doubled > 9 ? doubled - 9 : doubled);
    }
    return total + digit;
  }, 0);
  return sum % 10 === 0;
}

export const validators: Record<
  keyof TechnicianValues,
  (value: string) => string | null
> = {
  ...accountValidators,
  legal_name: required(FIELD_MESSAGES.legal_name),
  trade_name: optionalMax(FIELD_MESSAGES.trade_name),
  siret: (v) =>
    isValidSiret(v.replace(/\s+/g, "")) ? null : FIELD_MESSAGES.siret,
  address_line1: required(FIELD_MESSAGES.address_line1),
  address_line2: optionalMax(FIELD_MESSAGES.address_line2),
  postal_code: (v) =>
    /^[0-9]{5}$/.test(v.replace(/\s+/g, ""))
      ? null
      : FIELD_MESSAGES.postal_code,
  city: required(FIELD_MESSAGES.city, 100),
  bio: optionalMax(FIELD_MESSAGES.bio, BIO_MAX_LENGTH),
};
