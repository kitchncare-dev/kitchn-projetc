import "server-only";

import { apiFetch } from "@/lib/api/server";
import { getCoverage } from "@/lib/technician/context";

import type { ScheduleItem, SchedulePage } from "./types";

// Lecture du planning à l'API (côté serveur uniquement). null : session expirée (401).

async function read(path: string, accessToken: string): Promise<SchedulePage | null> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Planning indisponible");
  const body = (await response.json()) as { items: ScheduleItem[] };
  return { items: body.items, fetchedAt: Date.now() };
}

export function fetchCustomerSchedule(accessToken: string, organizationId: string) {
  return read(`/v1/organizations/${encodeURIComponent(organizationId)}/schedule`, accessToken);
}

export async function fetchTechnicianSchedule(accessToken: string): Promise<SchedulePage | null> {
  const [page, coverage] = await Promise.all([read("/v1/me/schedule", accessToken), getCoverage(accessToken)]);
  if (!page) return null;
  return {
    ...page,
    availability: coverage
      ? {
          weekly_hours: coverage.availability.weekly_hours,
          time_off: coverage.upcoming_time_off,
          can_edit: coverage.allowed_actions.includes("update"),
        }
      : null,
  };
}
