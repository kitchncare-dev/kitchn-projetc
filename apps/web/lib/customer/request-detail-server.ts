import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { ServiceRequestDetail, StatusHistoryEntry } from "@/lib/customer/request-detail";
import type { Intervention } from "@/lib/intervention";
import type { Diagnosis, Quote } from "@/lib/quote";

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
