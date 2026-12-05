import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";

/** Page d'une rubrique pas encore faite : le lien existe déjà dans la navigation. */
export function ComingSoon({ title, text }: { title: string; text: string }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
        <p className="mt-2 text-muted-foreground">{text}</p>
        <p className="mt-2 text-muted-foreground">Cette page arrive bientôt.</p>
        <Link
          href="/accueil"
          className={buttonVariants({ variant: "outline", size: "touch", className: "mt-8" })}
        >
          Retour à l&apos;accueil
        </Link>
      </div>
    </main>
  );
}
