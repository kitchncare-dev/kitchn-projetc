import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { MfaStatus, PlatformAccess } from "@/lib/admin/platform";

// Lectures de l'accès plateforme. `null` : session refusée (401). Une erreur de l'API est levée.

export async function fetchPlatformAccess(accessToken: string): Promise<PlatformAccess | null> {
  const response = await apiFetch("/v1/me/permissions", { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Permissions indisponibles");
  return ((await response.json()) as { platform: PlatformAccess }).platform;
}

export async function fetchMfaStatus(accessToken: string): Promise<MfaStatus | null> {
  const response = await apiFetch("/v1/auth/mfa", { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Second facteur indisponible");
  return (await response.json()) as MfaStatus;
}
