import Link from "next/link";
import type { ReactNode } from "react";

import { DismissibleNotice } from "@/components/site/dismissible-notice";
import { BackLink, Fronton, PageBody } from "@/components/ui/fronton";
import { isNoticeHidden } from "@/lib/notices/server";

// Gabarit des pages du profil technicien (T03, T04, T05) : retour au profil, titre, contenu.

export function ProfileSection({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton
        back={<BackLink href="/technicien/profil">Mon profil</BackLink>}
        title={title}
        meta={meta ? <p className="max-w-prose">{meta}</p> : undefined}
      />
      <PageBody>{children}</PageBody>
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
    <DismissibleNotice notice="profil-verrouille" muted>
      Votre profil ne peut pas être modifié pour le moment. Consultez{" "}
      <Link href="/technicien/dossier" className="text-anchor">
        votre dossier
      </Link>{" "}
      pour en savoir plus.
    </DismissibleNotice>
  );
}
