import type { Metadata } from "next";
import { Suspense } from "react";

import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

import { ResetPasswordForm } from "./reset-form";

// P05 : nouveau mot de passe (docs/web/pages-communes.md, F02). Adresse fixée par l'e-mail de l'API
// (PASSWORD_RESET_PATH) : /reset-password?token=…

export const metadata: Metadata = {
  title: "Nouveau mot de passe",
  // Le jeton est dans l'adresse : ne pas l'envoyer à un autre site.
  referrer: "no-referrer",
  robots: { index: false },
};

export default function ResetPasswordPage() {
  return (
    <>
      <SiteHeader />
      <main
        id="contenu"
        className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:pt-24"
      >
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">
            Nouveau mot de passe
          </h1>
          <p className="mt-2 text-muted-foreground">
            Choisissez le mot de passe de votre compte Kitchn.
          </p>
          <div className="mt-8">
            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  className="h-40 animate-pulse rounded-md bg-muted"
                />
              }
            >
              <ResetPasswordForm />
            </Suspense>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
