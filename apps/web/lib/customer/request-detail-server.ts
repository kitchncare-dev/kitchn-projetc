import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { ServiceRequestDetail, StatusHistoryEntry } from "@/lib/customer/request-detail";
import type { Intervention } from "@/lib/intervention";
import type { Diagnosis, Quote } from "@/lib/quote";
import type { TechnicianCard } from "@/lib/customer/technician-card";

// Lectures de R03. `null` : session perdue (401) ; `undefined` : introuvable (404, ou 403 : la demande d'une autre
// organisation n'existe pas pour cet utilisateur).

const base = (id: string) => `/v1/service-requests/${encodeURIComponent(id)}`;

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404 || response.status === 403) return undefined;
  if (!response.ok) throw new Error("Demande indisponible");
  return (await response.json()) as T;
}

export const fetchRequest = (accessToken: string, id: string) => read<ServiceRequestDetail>(accessToken, base(id));

export const fetchStatusHistory = (accessToken: string, id: string) =>
  read<StatusHistoryEntry[]>(accessToken, `${base(id)}/status-history`);

export const fetchRequestDiagnosis = (accessToken: string, id: string) =>
  read<Diagnosis>(accessToken, `${base(id)}/diagnosis`);

export const fetchRequestQuote = (accessToken: string, id: string) => read<Quote>(accessToken, `${base(id)}/quote`);

export const fetchRequestIntervention = (accessToken: string, id: string) =>
  read<Intervention>(accessToken, `${base(id)}/intervention`);

/** Prix final d'une demande clôturée (centimes) : déplacement + devis réalisé, calculé par l'API. */
export type FinalPrice = {
  travel_fee_cents: number;
  quote_total_cents: number | null;
  quote_subtotal_cents: number | null;
  quote_vat_cents: number | null;
  total_cents: number;
  currency: string;
};

/** Lu seulement pour une demande clôturée ; `undefined` si la lecture échoue (l'en-tête garde le déplacement). */
export async function fetchFinalPrice(accessToken: string, id: string): Promise<FinalPrice | null | undefined> {
  try {
    return await read<FinalPrice>(accessToken, `${base(id)}/final-price`);
  } catch {
    return undefined;
  }
}

/** Code de démarrage à donner au technicien (null quand il ne sert plus) ; `undefined` si la lecture échoue. */
export type StartCodeView = {
  start_code: {
    code: string;
    locked: boolean;
    purpose: "ARRIVAL" | "SCHEDULED_START";
    /** Minutes sur place qui remplacent le code (réglage de la plateforme) */
    presence_minutes: number;
    allowed_actions: string[];
  } | null;
};

export async function fetchRequestStartCode(accessToken: string, id: string): Promise<StartCodeView | undefined> {
  try {
    return (await read<StartCodeView>(accessToken, `${base(id)}/start-code`)) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Avis sur l'intervention (F23) : null tant qu'il n'est pas donné ; « review » s'il peut l'être. */
export type ReviewState = {
  review: {
    id: string;
    punctuality_rating: number;
    competence_rating: number;
    comment: string | null;
    /** Commentaire masqué par l'administration après un signalement (le texte n'est plus renvoyé). */
    comment_hidden: boolean;
    author_first_name: string | null;
    created_at: string;
  } | null;
  /** Fin de la période pour noter : une semaine après la clôture (F23, R26). */
  deadline: string | null;
  allowed_actions: string[];
};

/** Lu seulement pour une demande clôturée ; `undefined` si la lecture échoue (le bloc ne s'affiche pas). */
export async function fetchReview(accessToken: string, id: string): Promise<ReviewState | null | undefined> {
  try {
    return await read<ReviewState>(accessToken, `${base(id)}/review`);
  } catch {
    return undefined;
  }
}

/** Fiche du technicien de la demande (photo, ville de départ, avis, favori) ; undefined : indisponible. */
export async function fetchTechnicianCard(accessToken: string, id: string): Promise<TechnicianCard | null | undefined> {
  try {
    return await read<TechnicianCard>(accessToken, `${base(id)}/technician`);
  } catch {
    return undefined;
  }
}
