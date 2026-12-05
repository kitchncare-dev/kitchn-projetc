import type { Metadata } from "next";
import { Suspense } from "react";

import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

import { VerifyEmail } from "./verify-email";

// P06 : vérification de l'adresse e-mail (docs/web/pages-communes.md, F02, F12). Adresse fixée par l'e-mail
// de l'API (EMAIL_VERIFICATION_PATH) : /verify-email?token=…

export const metadata: Metadata = {
  title: "Vérification de l'adresse e-mail",
  // Le jeton est dans l'adresse : ne pas l'envoyer à un autre site.
  referrer: "no-referrer",
  robots: { index: false },
};

export default function VerifyEmailPage() {
  return (
    <>
      <SiteHeader />
      <main
        id="contenu"
        className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:pt-24"
      >
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">
            Vérification de l&apos;adresse e-mail
          </h1>
          <div className="mt-8">
            <Suspense
              fallback={
                <p className="text-muted-foreground">Vérification en cours…</p>
              }
            >
              <VerifyEmail />
            </Suspense>
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
