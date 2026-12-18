// Établissements du restaurateur (R20, R21, F04) : types de l'API et champs du formulaire.

import type { EstablishmentKind } from "@/lib/customer/establishment-kinds";

export type Establishment = {
  id: string;
  name: string;
  kind: EstablishmentKind | null;
  address_line1: string;
  address_line2: string | null;
  postal_code: string;
  city: string;
  country_code: string;
  contact_name: string | null;
  contact_phone: string | null;
  access_instructions: string | null;
  /** Photo pour trouver le lieu (entrée, accueil…), lue par /bff/etablissements/{id}/photo-acces */
  has_access_photo?: boolean;
  archived_at: string | null;
  created_at: string;
};

export type EstablishmentLibrary = { id: string; name: string; equipment_count?: number };

/** Champs du formulaire (création et fiche) ; une valeur facultative vide est envoyée à `null`. */
export type EstablishmentInput = {
  name: string;
  /** Vide : pas encore choisi (établissements créés avant le 2026-12-10). */
  kind: EstablishmentKind | "";
  address_line1: string;
  address_line2: string;
  postal_code: string;
  city: string;
  contact_name: string;
  contact_phone: string;
  access_instructions: string;
};

export const EMPTY_ESTABLISHMENT: EstablishmentInput = {
  name: "",
  kind: "",
  address_line1: "",
  address_line2: "",
  postal_code: "",
  city: "",
  contact_name: "",
  contact_phone: "",
  access_instructions: "",
};

export function toInput(establishment: Establishment): EstablishmentInput {
  return {
    name: establishment.name,
    kind: establishment.kind ?? "",
    address_line1: establishment.address_line1,
    address_line2: establishment.address_line2 ?? "",
    postal_code: establishment.postal_code,
    city: establishment.city,
    contact_name: establishment.contact_name ?? "",
    contact_phone: establishment.contact_phone ?? "",
    access_instructions: establishment.access_instructions ?? "",
  };
}
