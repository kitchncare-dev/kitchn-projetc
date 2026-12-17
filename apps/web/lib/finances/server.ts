import "server-only";

import { apiFetch } from "@/lib/api/server";

import {
  FINANCE_OPERATIONS_PAGE,
  MONTH_PATTERN,
  type FinanceHistoryPage,
  type FinanceOperationsPage,
  type FinancePage,
  type FinanceSummary,
} from "./types";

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

async function readHistory(
  path: string,
  before: string | null,
  accessToken: string,
): Promise<FinanceHistoryPage | null> {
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

const CUSTOMER_PATH = (organizationId: string) => `/v1/organizations/${encodeURIComponent(organizationId)}/finances`;

async function readOperations(
  path: string,
  month: string | null,
  offset: number,
  accessToken: string,
): Promise<FinanceOperationsPage | null> {
  const query = new URLSearchParams({
    limit: String(FINANCE_OPERATIONS_PAGE),
    offset: String(Math.max(0, offset)),
  });
  if (month && MONTH_PATTERN.test(month)) query.set("month", month);
  const response = await apiFetch(`${path}/operations?${query}`, {
    accessToken,
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Opérations indisponibles");
  return (await response.json()) as FinanceOperationsPage;
}

export function fetchCustomerFinanceOperations(
  accessToken: string,
  organizationId: string,
  month: string | null,
  offset: number,
) {
  return readOperations(CUSTOMER_PATH(organizationId), month, offset, accessToken);
}

export function fetchTechnicianFinanceOperations(accessToken: string, month: string | null, offset: number) {
  return readOperations("/v1/me/finances", month, offset, accessToken);
}

/** Export CSV produit par l'API, relayé tel quel (null : session expirée). */
async function readExport(path: string, month: string | null, accessToken: string): Promise<Response | null> {
  const query = month && MONTH_PATTERN.test(month) ? `?month=${month}` : "";
  const response = await apiFetch(`${path}/export${query}`, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Export indisponible");
  return response;
}

export function fetchCustomerFinanceExport(accessToken: string, organizationId: string, month: string | null) {
  return readExport(CUSTOMER_PATH(organizationId), month, accessToken);
}

export function fetchTechnicianFinanceExport(accessToken: string, month: string | null) {
  return readExport("/v1/me/finances", month, accessToken);
}
