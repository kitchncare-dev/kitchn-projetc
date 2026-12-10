import "server-only";

import type { DispatchSettings, QuoteSettings } from "@/lib/admin/settings";
import { apiFetch } from "@/lib/api/server";

// Lectures des paramètres en vigueur. `null` : session perdue (401) ; `undefined` : refusé.

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 403 || response.status === 404) return undefined;
  if (!response.ok) throw new Error("Administration indisponible");
  return (await response.json()) as T;
}

export const fetchDispatchSettings = (accessToken: string) => read<DispatchSettings>(accessToken, "/v1/admin/dispatch-settings");
export const fetchQuoteSettings = (accessToken: string) => read<QuoteSettings>(accessToken, "/v1/admin/quote-settings");

export type AppearanceSettings = { id: string; version: number; palette: string; created_at: string };
export const fetchAppearance = (accessToken: string) => read<AppearanceSettings>(accessToken, "/v1/admin/appearance");
