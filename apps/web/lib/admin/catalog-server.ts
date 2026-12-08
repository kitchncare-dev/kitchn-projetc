import "server-only";

import type { AdminBrand, AttributeDefinition, Category, EquipmentType, EquipmentTypeDetail, TravelFeeSettings } from "@/lib/admin/catalog";
import { apiFetch } from "@/lib/api/server";

// Lectures du catalogue et des frais de déplacement. `null` : session perdue (401) ; `undefined` : refusé ou introuvable.

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 403 || response.status === 404) return undefined;
  if (!response.ok) throw new Error("Administration indisponible");
  return (await response.json()) as T;
}

export const CATALOG_PAGE_SIZE = 50;

export const fetchCategories = (accessToken: string) => read<Category[]>(accessToken, "/v1/admin/catalog/categories");

export function fetchTypes(accessToken: string, filter: { category_id: string | null; q: string | null; is_active: string | null; page: number }) {
  const params = new URLSearchParams({ limit: String(CATALOG_PAGE_SIZE), offset: String((filter.page - 1) * CATALOG_PAGE_SIZE) });
  if (filter.category_id) params.set("category_id", filter.category_id);
  if (filter.q) params.set("q", filter.q);
  if (filter.is_active) params.set("is_active", filter.is_active);
  return read<{ items: EquipmentType[]; total: number }>(accessToken, `/v1/admin/catalog/equipment-types?${params}`);
}

/** Tous les types (pages de 100), pour associer des types à une marque. */
export async function fetchAllTypes(accessToken: string): Promise<EquipmentType[] | null | undefined> {
  const all: EquipmentType[] = [];
  for (let offset = 0; offset < 2000; offset += 100) {
    const page = await read<{ items: EquipmentType[]; total: number }>(accessToken, `/v1/admin/catalog/equipment-types?limit=100&offset=${offset}`);
    if (!page) return page;
    all.push(...page.items);
    if (all.length >= page.total || page.items.length === 0) break;
  }
  return all;
}

export const fetchType = (accessToken: string, id: string) =>
  read<EquipmentTypeDetail>(accessToken, `/v1/catalog/equipment-types/${encodeURIComponent(id)}`);

export const fetchAttributeDefinitions = (accessToken: string) =>
  read<AttributeDefinition[]>(accessToken, "/v1/admin/catalog/attribute-definitions");

export function fetchBrands(accessToken: string, filter: { q: string | null; is_active: string | null; page: number }) {
  const params = new URLSearchParams({ limit: String(CATALOG_PAGE_SIZE), offset: String((filter.page - 1) * CATALOG_PAGE_SIZE) });
  if (filter.q) params.set("q", filter.q);
  if (filter.is_active) params.set("is_active", filter.is_active);
  return read<{ items: AdminBrand[]; total: number }>(accessToken, `/v1/admin/catalog/brands?${params}`);
}

export const fetchTravelFees = (accessToken: string) => read<TravelFeeSettings>(accessToken, "/v1/admin/travel-fees");
