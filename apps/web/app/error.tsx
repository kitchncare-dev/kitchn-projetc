"use client";

import Link from "next/link";

import { SmokingOven } from "@/components/site/error-illustrations";
import { ErrorScene } from "@/components/site/error-scene";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";

// Erreur hors des espaces qui ont la leur (par ex. contexte de session illisible) : texte en français, sans détail technique.
export default function RootError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <ErrorScene
        code="Erreur 500"
        title="Le four a surchauffé"
        illustration={<SmokingOven className="w-full" />}
        actions={
          <>
            <Button type="button" size="touch" onPress={() => retry()}>
              Réessayer
            </Button>
            <Link href="/" prefetch={false} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Retour à l&apos;accueil
            </Link>
          </>
        }
      >
        <p>Le problème vient de chez nous, pas de votre côté. Réessayez dans quelques instants.</p>
      </ErrorScene>
    </main>
  );
}
