import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { Intervention } from "@/lib/intervention";
import {
  HISTORY_PAGE_SIZE,
  OFFERS_PAGE_SIZE,
  type MissionHistoryItem,
  type MissionHistoryPage,
  type Assignment,
  type AssignmentsPage,
  type Diagnosis,
  type Quote,
  type Offer,
  type OffersPage,
} from "@/lib/technician/offers";
import type { MapPosition, MissionMap } from "@/lib/technician/mission-map";

// Lectures de l'espace technicien (routes `/v1/me/…` et `/v1/offers/…`) ; `null` si l'API répond 401.

export async function fetchOffersPage(accessToken: string, status: string, page: number): Promise<OffersPage | null> {
  const query = new URLSearchParams({
    status,
    limit: String(OFFERS_PAGE_SIZE),
    offset: String((page - 1) * OFFERS_PAGE_SIZE),
  });
  const response = await apiFetch(`/v1/me/offers?${query}`, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Propositions indisponibles");
  const body = (await response.json()) as { items: Offer[]; total: number };
  return { ...body, fetchedAt: Date.now() };
}

/** Une proposition ; `undefined` si elle n'existe pas pour ce technicien (404). */
export async function fetchOffer(accessToken: string, id: string): Promise<Offer | null | undefined> {
  const response = await apiFetch(`/v1/offers/${encodeURIComponent(id)}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404 || response.status === 403 || response.status === 400) return undefined;
  if (!response.ok) throw new Error("Proposition indisponible");
  return (await response.json()) as Offer;
}

/** Missions en cours (affectations actives). */
export async function fetchAssignments(accessToken: string): Promise<AssignmentsPage | null> {
  const response = await apiFetch("/v1/me/assignments?limit=100", { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Missions indisponibles");
  const body = (await response.json()) as { items: Assignment[]; total: number };
  return { ...body, fetchedAt: Date.now() };
}

export async function fetchAssignment(accessToken: string, id: string): Promise<Assignment | null | undefined> {
  const response = await apiFetch(`/v1/assignments/${encodeURIComponent(id)}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404 || response.status === 403 || response.status === 400) return undefined;
  if (!response.ok) throw new Error("Mission indisponible");
  return (await response.json()) as Assignment;
}

/** Rapport ou devis de la mission ; `undefined` s'il n'existe pas encore (404). */
async function optional<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error("Mission indisponible");
  return (await response.json()) as T;
}

export const fetchDiagnosis = (accessToken: string, assignmentId: string) =>
  optional<Diagnosis>(accessToken, `/v1/assignments/${encodeURIComponent(assignmentId)}/diagnosis`);

export const fetchQuote = (accessToken: string, assignmentId: string) =>
  optional<Quote>(accessToken, `/v1/assignments/${encodeURIComponent(assignmentId)}/quote`);

export const fetchIntervention = (accessToken: string, assignmentId: string) =>
  optional<Intervention>(accessToken, `/v1/assignments/${encodeURIComponent(assignmentId)}/intervention`);

/** Missions terminées (historique) ; null : session expirée. */
export async function fetchMissionHistory(accessToken: string, page: number): Promise<MissionHistoryPage | null> {
  const query = new URLSearchParams({
    limit: String(HISTORY_PAGE_SIZE),
    offset: String((page - 1) * HISTORY_PAGE_SIZE),
  });
  const response = await apiFetch(`/v1/me/interventions?${query}`, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Historique indisponible");
  return (await response.json()) as MissionHistoryPage;
}

/** Une mission terminée ; null : session expirée, undefined : introuvable (pas à lui ou pas terminée). */
export async function fetchMissionHistoryItem(
  accessToken: string,
  id: string,
): Promise<MissionHistoryItem | null | undefined> {
  const response = await apiFetch(`/v1/me/interventions/${encodeURIComponent(id)}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404 || response.status === 400) return undefined;
  if (!response.ok) throw new Error("Mission indisponible");
  return (await response.json()) as MissionHistoryItem;
}

/** Mini-carte (T00, T10) ; `undefined` sans dossier technicien (404). */
export async function fetchMissionMap(accessToken: string, position: MapPosition | null): Promise<MissionMap | null | undefined> {
  const query = position ? `?${new URLSearchParams({ latitude: String(position.latitude), longitude: String(position.longitude) })}` : "";
  const response = await apiFetch(`/v1/me/mission-map${query}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error("Carte indisponible");
  const body = (await response.json()) as Omit<MissionMap, "fetchedAt">;
  return { ...body, fetchedAt: Date.now() };
}
