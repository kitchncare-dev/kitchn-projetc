import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter, SiteHeader, Wordmark } from "@/components/site/site-chrome";

import { LoginForm } from "./login-form";

// P02 : connexion (docs/web/pages-communes.md, F02). Carte centrée : marque, titre, champs, filet, bouton, lien
// d'inscription ; dessous, à qui sert le compte. Pas de connexion par un compte Google tant qu'il n'y a pas d'ADR.

export const metadata: Metadata = {
  title: "Se connecter",
};

export default function LoginPage() {
  return (
    <>
      <SiteHeader showLogin={false} />
      <main id="contenu" className="flex flex-1 flex-col items-center justify-center gap-8 px-4 py-10 sm:px-8 sm:py-16">
        <div className="flex w-full max-w-sm flex-col items-center rounded-xl border border-border bg-card p-6 shadow-sm sm:p-8">
          <Wordmark className="text-2xl" />
          <h1 className="mt-2 text-center text-2xl font-bold tracking-tight">Se connecter</h1>
          <p className="mt-2 text-center text-sm text-muted-foreground">Accédez à vos demandes, missions et devis.</p>

          <div className="mt-8 w-full">
            <LoginForm />
          </div>

          <p className="mt-6 text-center text-sm text-muted-foreground">
            Pas encore de compte ?{" "}
            <Link href="/inscription" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
              Créer un compte
            </Link>
          </p>
        </div>

        <p className="max-w-sm text-center text-sm text-muted-foreground">
          Un seul compte, que vous soyez restaurateur ou technicien. Une question avant de vous inscrire ?{" "}
          <Link href="/contact" className="font-medium text-foreground underline underline-offset-4">
            Nous contacter
          </Link>
        </p>
      </main>
      <SiteFooter />
    </>
  );
}
