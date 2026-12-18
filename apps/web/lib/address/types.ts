// Suggestions d'adresses (ADR 0017) : proposées par l'API (service d'adresses de l'État), jamais appelé par le
// navigateur directement. Choisir une suggestion remplit la rue, le code postal et la ville.

export type AddressSuggestion = {
  label: string;
  address_line1: string;
  postal_code: string;
  city: string;
  country_code: string;
  latitude: number;
  longitude: number;
};

export const ADDRESS_BFF_PATH = "/bff/adresses";

/** Nombre de caractères avant de proposer des adresses. */
export const ADDRESS_MIN_CHARS = 3;
