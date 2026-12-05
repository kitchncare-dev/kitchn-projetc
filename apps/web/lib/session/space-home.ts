import "server-only";

import { apiFetch } from "@/lib/api/server";

/**
 * Accueil de l'espace d'une personne connectée, ou `null` pour l'accueil public (docs/web/espaces.md).
 * Utilisé par proxy.ts (« / ») et par la connexion (pas d'adresse de retour).
 */
export async function spaceHome(accessToken: string): Promise<string | null> {
  try {
    const response = await apiFetch("/v1/me/organizations?limit=100", { accessToken });
    if (!response.ok) return null;
    const { items } = (await response.json()) as { items: { type: string }[] };
    // shortcut: pas encore d'organisation active choisie (/choisir-un-espace) : un compte qui a les deux types
    // va dans l'espace technicien. Sans organisation, premiers pas (/bienvenue) à faire : accueil public.
    if (items.some((organization) => organization.type === "TECHNICIAN")) return "/technicien/dossier";
    if (items.some((organization) => organization.type === "CUSTOMER")) return "/demandes";
    return null;
    // shortcut: seul l'espace technicien existe ; restaurateur (/demandes) et premiers pas (/bienvenue)
    // restent sur l'accueil public jusqu'à ce que leurs pages soient faites.
    return items.some((organization) => organization.type === "TECHNICIAN") ? "/technicien/dossier" : null;
  } catch {
    return null;
  }
}
