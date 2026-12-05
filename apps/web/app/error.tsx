"use client";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";

// Erreur hors des espaces qui ont la leur (par ex. contexte de session illisible) : texte en français, sans détail technique.
export default function RootError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Page indisponible</h1>
        <p className="mt-2 text-muted-foreground">
          Le service ne répond pas pour le moment. Réessayez dans quelques instants.
        </p>
        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
          <Button type="button" size="touch" onPress={() => retry()}>
            Réessayer
          </Button>
          <Link href="/" prefetch={false} className={buttonVariants({ variant: "outline", size: "touch" })}>
            Retour à l&apos;accueil
          </Link>
        </div>
      </div>
    </main>
  );
}
