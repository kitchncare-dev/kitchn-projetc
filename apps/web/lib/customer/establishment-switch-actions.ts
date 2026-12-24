"use server";

import { ApiUnavailableError } from "@/lib/api/server";
import { fetchEstablishment } from "@/lib/customer/establishments-server";
import { getFreshAccessToken, storeActiveEstablishment } from "@/lib/session/cookies";

// « Changer d'établissement » (menu du profil) : seule façon de poser le cookie `kitchn_establishment`. L'identifiant
// reçu du navigateur n'est accepté que si l'API donne accès à cet établissement.

export type SwitchResult = { ok: true } | { ok: false; message: string };

export async function switchEstablishment(establishmentId: string): Promise<SwitchResult> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return { ok: false, message: "Votre session a expiré. Connectez-vous, puis réessayez." };
    const establishment = await fetchEstablishment(accessToken, establishmentId);
    if (establishment === null)
      return { ok: false, message: "Votre session a expiré. Connectez-vous, puis réessayez." };
    if (!establishment || establishment.archived_at)
      return { ok: false, message: "Vous n’avez plus accès à cet établissement. Rechargez la page." };
    await storeActiveEstablishment(establishment.id);
    return { ok: true };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { ok: false, message: "Le service ne répond pas pour le moment. Réessayez dans quelques instants." };
    throw error;
  }
}
