import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "lucide-react";

import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

// P03 : choix du profil avant l'inscription. Restaurateur et technicien n'ont pas le même formulaire.

export const metadata: Metadata = {
  title: "Créer un compte",
};

export default function SignupChoicePage() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:pt-24">
        <div className="mx-auto w-full max-w-lg">
          <h1 className="text-3xl font-semibold tracking-tight">Créer un compte</h1>
          <p className="mt-2 text-muted-foreground">Vous vous inscrivez en tant que :</p>

          <ul className="mt-8 divide-y divide-border border-y border-border">
            <li>
              <Link
                href="/inscription/restaurateur"
                className="group flex items-center gap-4 py-6 outline-none focus-visible:bg-accent"
              >
                <span className="flex flex-1 flex-col gap-1">
                  <span className="font-heading text-xl font-semibold group-hover:text-primary">
                    Restaurateur
                  </span>
                  <span className="text-muted-foreground">
                    Café, hôtel ou restaurant : vous signalez les pannes de vos équipements et suivez les
                    interventions.
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary"
                />
              </Link>
            </li>
            <li>
              <Link
                href="/inscription/technicien"
                className="group flex items-center gap-4 py-6 outline-none focus-visible:bg-accent"
              >
                <span className="flex flex-1 flex-col gap-1">
                  <span className="font-heading text-xl font-semibold group-hover:text-primary">Technicien</span>
                  <span className="text-muted-foreground">
                    Indépendant de la maintenance en cuisine professionnelle : vous recevez des demandes dans
                    votre zone, une fois votre dossier vérifié.
                  </span>
                </span>
                <ArrowRight
                  aria-hidden="true"
                  className="size-5 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1 group-hover:text-primary"
                />
              </Link>
            </li>
          </ul>

          <p className="mt-10 text-muted-foreground">
            Déjà un compte ?{" "}
            <Link href="/connexion" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
              Se connecter
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
