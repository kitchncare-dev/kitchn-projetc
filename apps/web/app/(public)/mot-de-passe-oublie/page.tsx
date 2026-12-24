import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

import { ForgotPasswordForm } from "./forgot-form";

// P04 : mot de passe oublié (docs/web/pages-communes.md, F02).

export const metadata: Metadata = {
  title: "Mot de passe oublié",
};

export default function ForgotPasswordPage() {
  return (
    <>
      <SiteHeader />
      <main
        id="contenu"
        className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:pt-24"
      >
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">
            Mot de passe oublié
          </h1>
          <p className="mt-2 text-muted-foreground">
            Indiquez l&apos;adresse e-mail de votre compte : vous recevrez un
            lien pour choisir un nouveau mot de passe.
          </p>

          <div className="mt-8">
            <ForgotPasswordForm />
          </div>

          <p className="mt-10 border-t border-border pt-6 text-muted-foreground">
            Vous vous en souvenez ?{" "}
            <Link
              href="/connexion"
              className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
            >
              Se connecter
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
