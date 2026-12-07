"use server";

import { cookies } from "next/headers";

import { EMAIL_BANNER_COOKIE, EMAIL_BANNER_HIDE_DAYS } from "@/lib/auth/email-banner-cookie";
import { getSessionContext } from "@/lib/session/context";

// Bandeau « E-mail non vérifié » masqué par la personne : il revient après quelques jours. Le cookie porte
// l'identifiant du compte : le masquer ne le masque pas pour une autre personne connectée sur le même appareil.

export async function hideEmailBanner(): Promise<void> {
  const session = await getSessionContext().catch(() => null);
  if (!session) return;
  (await cookies()).set(EMAIL_BANNER_COOKIE, session.me.id, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: EMAIL_BANNER_HIDE_DAYS * 24 * 60 * 60,
  });
}
