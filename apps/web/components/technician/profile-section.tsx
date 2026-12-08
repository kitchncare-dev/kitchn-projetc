import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import type { ReactNode } from "react";

import { DismissibleNotice } from "@/components/site/dismissible-notice";
import { isNoticeHidden } from "@/lib/notices/server";

// Gabarit des pages du profil technicien (T03, T04, T05) : retour au profil, titre, introduction, contenu.

export function ProfileSection({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/technicien/profil"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Mon profil
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-muted-foreground">{intro}</p>
        <div className="mt-8">{children}</div>
      </div>
    </main>
  );
}

/**
 * Profil verrouillé (refusé, organisation suspendue) : lecture seule, l'API refuserait la modification.
 * Rappel qu'on peut masquer jusqu'au lendemain (règle 4).
 */
export async function LockedNotice({ userId }: { userId: string }) {
  if (await isNoticeHidden("profil-verrouille", userId)) return null;
  return (
    <DismissibleNotice notice="profil-verrouille" muted className="mb-8">
      Votre profil ne peut pas être modifié pour le moment. Consultez{" "}
      <Link href="/technicien/dossier" className="font-medium text-foreground underline underline-offset-4">
        votre dossier
      </Link>{" "}
      pour en savoir plus.
    </DismissibleNotice>
  );
}

export function SectionSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-6 w-1/3 animate-pulse rounded-md bg-muted" />
      <div className="h-40 animate-pulse rounded-md bg-muted" />
      <div className="h-6 w-1/2 animate-pulse rounded-md bg-muted" />
      <div className="h-40 animate-pulse rounded-md bg-muted" />
    </div>
  );
}
