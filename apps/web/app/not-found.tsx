import Link from "next/link";

import { EmptyColdRoom } from "@/components/site/error-illustrations";
import { ErrorScene } from "@/components/site/error-scene";
import { buttonVariants } from "@/components/ui/button-variants";

export const metadata = { title: "Page introuvable" };

// 404 : adresse inconnue, ou page d'un espace auquel la personne n'a pas accès (proxy.ts répond aussi par cette page).
export default function NotFound() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <ErrorScene
        code="Erreur 404"
        title="Page introuvable"
        illustration={<EmptyColdRoom className="w-full" />}
        actions={
          <Link href="/" prefetch={false} className={buttonVariants({ size: "touch" })}>
            Retour à l&apos;accueil
          </Link>
        }
      >
        <p>Nous avons vidé la chambre froide, étagère par étagère : cette page n&apos;y est pas.</p>
        <p>Cette adresse ne correspond à aucune page, ou elle ne fait pas partie de votre espace.</p>
      </ErrorScene>
    </main>
  );
}
