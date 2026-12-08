"use server";

import { cookies } from "next/headers";

import { getSessionContext } from "@/lib/session/context";

import { NOTICES, type NoticeKey, noticeCookie } from "./config";

/** Masque un rappel pour le compte connecté, pendant le délai prévu pour ce rappel. */
export async function hideNotice(key: NoticeKey): Promise<void> {
  if (!Object.hasOwn(NOTICES, key)) return;
  const session = await getSessionContext().catch(() => null);
  if (!session) return;
  (await cookies()).set(noticeCookie(key), session.me.id, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/",
    maxAge: NOTICES[key].days * 24 * 60 * 60,
  });
}
