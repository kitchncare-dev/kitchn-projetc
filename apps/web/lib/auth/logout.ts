"use server";

import { redirect } from "next/navigation";

import { apiFetch } from "@/lib/api/server";
import { clearSessionCookies, readAccessToken } from "@/lib/session/cookies";

/** « Se déconnecter » : ferme la session côté API (au mieux), puis efface les cookies et revient à l'accueil. */
export async function logout() {
  const accessToken = await readAccessToken();
  if (accessToken) {
    // Échec sans conséquence pour la personne : les cookies sont effacés de toute façon.
    await apiFetch("/v1/auth/logout", { method: "POST", accessToken }).catch(
      () => undefined,
    );
  }
  await clearSessionCookies();
  redirect("/");
}
