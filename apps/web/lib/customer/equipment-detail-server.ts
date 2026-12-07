import "server-only";

import { apiFetch } from "@/lib/api/server";
import type {
  EquipmentDetail,
  EquipmentDocument,
  EquipmentEvent,
  HistoryEntry,
} from "@/lib/customer/equipment-detail";

// Lectures de R12. `null` : session perdue (401) ; `undefined` : introuvable (404, ou 403 : l'équipement d'une
// autre organisation n'existe pas pour cet utilisateur).

const base = (id: string) => `/v1/equipment/${encodeURIComponent(id)}`;

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404 || response.status === 403) return undefined;
  if (!response.ok) throw new Error("Équipement indisponible");
  return (await response.json()) as T;
}

export const fetchEquipment = (accessToken: string, id: string) => read<EquipmentDetail>(accessToken, base(id));

export const fetchDocuments = (accessToken: string, id: string) =>
  read<EquipmentDocument[]>(accessToken, `${base(id)}/documents`);

export const fetchHistory = (accessToken: string, id: string) =>
  read<{ items: HistoryEntry[]; total: number }>(accessToken, `${base(id)}/history?include_withdrawn=true&limit=100`);

export const fetchEvents = (accessToken: string, id: string) =>
  read<{ items: EquipmentEvent[]; total: number }>(accessToken, `${base(id)}/events?limit=100`);
