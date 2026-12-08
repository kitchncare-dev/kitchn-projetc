import "server-only";

import { cookies } from "next/headers";

import { type NoticeKey, noticeCookie } from "./config";

/** Vrai si ce compte a masqué ce rappel et que le délai n'est pas écoulé. */
export async function isNoticeHidden(key: NoticeKey, userId: string): Promise<boolean> {
  return (await cookies()).get(noticeCookie(key))?.value === userId;
}
