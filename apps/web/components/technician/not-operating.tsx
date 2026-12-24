import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";

/** Page de mission demandée avant l'acceptation du dossier : ce qu'il reste à faire, et où le faire. */
export function NotOperating({ what }: { what: string }) {
  return (
    <EmptyState
      title={`Pas encore de ${what}`}
      action={
        <Link href="/technicien/profil" className={buttonVariants({ size: "touch" })}>
          Voir mon profil
        </Link>
      }
    >
      Vous recevrez des propositions de mission une fois votre dossier accepté par l&apos;administration et vos
      justificatifs valables. Votre profil indique ce qu&apos;il reste à faire.
    </EmptyState>
  );
}
