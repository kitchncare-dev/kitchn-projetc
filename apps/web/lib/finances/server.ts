import "server-only";

import { apiFetch } from "@/lib/api/server";

import { MONTH_PATTERN, type FinanceHistoryPage, type FinancePage, type FinanceSummary } from "./types";

// Lecture des finances à l'API (côté serveur uniquement). null : session expirée (401).

async function read(path: string, month: string | null, accessToken: string): Promise<FinancePage | null> {
  const query = month && MONTH_PATTERN.test(month) ? `?month=${month}` : "";
  const response = await apiFetch(`${path}${query}`, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Finances indisponibles");
  const body = (await response.json()) as FinanceSummary;
  return { ...body, fetchedAt: Date.now() };
}

export function fetchCustomerFinances(accessToken: string, organizationId: string, month: string | null = null) {
  return read(`/v1/organizations/${encodeURIComponent(organizationId)}/finances`, month, accessToken);
}

export function fetchTechnicianFinances(accessToken: string, month: string | null = null) {
  return read("/v1/me/finances", month, accessToken);
}

async function readHistory(path: string, before: string | null, accessToken: string): Promise<FinanceHistoryPage | null> {
  const query = before && MONTH_PATTERN.test(before) ? `?before=${before}` : "";
  const response = await apiFetch(`${path}/history${query}`, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Historique indisponible");
  return (await response.json()) as FinanceHistoryPage;
}

export function fetchCustomerFinanceHistory(accessToken: string, organizationId: string, before: string | null) {
  return readHistory(`/v1/organizations/${encodeURIComponent(organizationId)}/finances`, before, accessToken);
}

export function fetchTechnicianFinanceHistory(accessToken: string, before: string | null) {
  return readHistory("/v1/me/finances", before, accessToken);
}
