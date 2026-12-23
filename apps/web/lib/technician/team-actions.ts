"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf, idempotency } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import type { NewTeamTechnician, TeamTechnician } from "@/lib/technician/team";

// Équipe technicienne (R14) : comptes des techniciens, attribution d'une demande, réaffectation d'une mission.
// En ligne seulement (ADR 0013) : ces actions préviennent quelqu'un ou créent un accès. Le mot de passe provisoire
// passe de l'API au navigateur dans la réponse, une seule fois : il n'est ni gardé, ni mis en cache, ni journalisé.

type Credentials = { ok: true; technician: TeamTechnician; temporaryPassword: string };
type Done = { ok: true };

async function call(path: string, body?: unknown, key?: string): Promise<Response | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    return await apiFetch(path, {
      method: "POST",
      accessToken,
      body: body === undefined ? undefined : JSON.stringify(body),
      headers: key ? idempotency(key) : undefined,
    });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

async function credentials(response: Response | ActionFailure): Promise<Credentials | ActionFailure> {
  if (!(response instanceof Response)) return response;
  if (!response.ok) return failureOf(response);
  const body = (await response.json()) as { technician: TeamTechnician; temporary_password: string };
  return { ok: true, technician: body.technician, temporaryPassword: body.temporary_password };
}

async function done(response: Response | ActionFailure): Promise<Done | ActionFailure> {
  if (!(response instanceof Response)) return response;
  return response.ok ? { ok: true } : failureOf(response);
}

export async function addTeamTechnician(organizationId: string, input: NewTeamTechnician) {
  return credentials(
    await call(`/v1/organizations/${organizationId}/technicians`, {
      first_name: input.first_name.trim(),
      last_name: input.last_name.trim(),
      email: input.email.trim(),
      phone: input.phone.trim() ? input.phone.trim() : null,
    }),
  );
}

export async function resetTeamPassword(organizationId: string, profileId: string) {
  return credentials(await call(`/v1/organizations/${organizationId}/technicians/${profileId}/temporary-password`));
}

export async function removeTeamTechnician(organizationId: string, profileId: string) {
  return done(await call(`/v1/organizations/${organizationId}/technicians/${profileId}/remove`));
}

/** Attribue une demande à un technicien de l'équipe : acceptation de sa proposition (même clé à chaque essai). */
export async function assignOffer(offerId: string, key: string) {
  return done(await call(`/v1/offers/${encodeURIComponent(offerId)}/accept`, undefined, key));
}

export async function reassignMission(assignmentId: string, technicianProfileId: string) {
  return done(await call(`/v1/assignments/${assignmentId}/reassign`, { technician_profile_id: technicianProfileId }));
}
