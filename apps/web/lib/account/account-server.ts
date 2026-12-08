import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { Profile, Session } from "@/lib/account/account";

// Lectures de Mon compte (P12) : `null` si la session est perdue (401), lève ApiUnavailableError si l'API ne
// répond pas (error.tsx de l'espace).

export async function fetchProfile(accessToken: string): Promise<Profile | null> {
  const response = await apiFetch("/v1/me", { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`GET /v1/me : ${response.status}`);
  return (await response.json()) as Profile;
}

export async function fetchSessions(accessToken: string): Promise<Session[] | null> {
  const response = await apiFetch("/v1/auth/sessions", { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error(`GET /v1/auth/sessions : ${response.status}`);
  return (await response.json()) as Session[];
}
