import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";

/** Page de mission demandée avant l'acceptation du dossier : ce qu'il reste à faire, et où le faire. */
export function NotOperating({ what }: { what: string }) {
  return (
    <div className="border-y border-border py-8">
      <h2 className="text-xl font-semibold">Pas encore de {what}</h2>
      <p className="mt-2 max-w-prose text-muted-foreground">
        Vous recevrez des propositions de mission une fois votre dossier accepté par l&apos;administration
        et vos justificatifs valables. Votre profil indique ce qu&apos;il reste à faire.
      </p>
      <Link href="/technicien/profil" className={buttonVariants({ size: "touch", className: "mt-6" })}>
        Voir mon profil
      </Link>
    </div>
  );
}
