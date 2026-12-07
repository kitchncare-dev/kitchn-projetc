"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import type { TimeOff, WeeklySlot } from "@/lib/technician/coverage";

// Profil d'activité du technicien (T03, T04, T05, F11). Rien n'est décidé ici : l'API vérifie le catalogue, géolocalise
// l'adresse, contrôle les horaires et les périodes ; ses messages sont affichés tels quels.
// - Compétences et horaires : remplacement complet, rejouable sans effet de bord ; actions « en file » (ADR 0013).
// - Zone : confirmée en ligne (l'adresse doit être retrouvée par l'API, la réponse dit si elle l'est).
// - Absences : confirmées en ligne (une période se juge par rapport au moment présent).

export type SkillsInput = { category_ids: string[]; equipment_type_ids: string[] };

export type ServiceAreaInput = {
  address_line1: string;
  address_line2: string | null;
  postal_code: string;
  city: string;
  radius_km: number;
  department_codes: string[];
};

export type AvailabilityInput = { is_available: boolean; weekly_hours: WeeklySlot[] };

export type TimeOffInput = { starts_at: string; ends_at: string; reason: string | null };

async function call<T>(
  path: string,
  init: { method: "PUT" | "POST"; body?: unknown },
  read: (response: Response) => Promise<T>,
): Promise<({ ok: true } & T) | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method: init.method,
      accessToken,
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!response.ok) return failureOf(response);
    return { ok: true, ...(await read(response)) };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const nothing = async () => ({});

export async function saveSkills(input: SkillsInput) {
  return call("/v1/me/technician-profile/skills", { method: "PUT", body: input }, nothing);
}

export async function saveServiceArea(input: ServiceAreaInput) {
  return call("/v1/me/technician-profile/service-area", { method: "PUT", body: input }, nothing);
}

export async function saveAvailability(input: AvailabilityInput) {
  return call("/v1/me/technician-profile/availability", { method: "PUT", body: input }, nothing);
}

export async function addTimeOff(input: TimeOffInput) {
  return call("/v1/me/technician-profile/time-off", { method: "POST", body: input }, async (response) => ({
    timeOff: (await response.json()) as TimeOff,
  }));
}

export async function cancelTimeOff(timeOffId: string) {
  return call(
    `/v1/me/technician-profile/time-off/${encodeURIComponent(timeOffId)}/cancel`,
    { method: "POST" },
    nothing,
  );
}
