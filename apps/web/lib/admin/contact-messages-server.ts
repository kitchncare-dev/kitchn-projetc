import "server-only";

import { CONTACT_MESSAGES_PAGE_SIZE, type AdminContactMessage, type ContactMessageStatus } from "@/lib/admin/contact-messages";
import { apiFetch } from "@/lib/api/server";

// Lecture des messages de contact. `null` : session perdue (401) ; `undefined` : refusé.

export async function fetchContactMessages(
  accessToken: string,
  status: ContactMessageStatus,
  page: number,
): Promise<{ items: AdminContactMessage[]; total: number; open_count: number } | null | undefined> {
  const params = new URLSearchParams({
    status,
    limit: String(CONTACT_MESSAGES_PAGE_SIZE),
    offset: String((page - 1) * CONTACT_MESSAGES_PAGE_SIZE),
  });
  const response = await apiFetch(`/v1/admin/contact-messages?${params}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 403) return undefined;
  if (!response.ok) throw new Error("Administration indisponible");
  return (await response.json()) as { items: AdminContactMessage[]; total: number; open_count: number };
}
