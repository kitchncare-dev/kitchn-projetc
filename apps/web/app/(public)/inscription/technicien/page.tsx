import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

import { LegalConsent, LegalConsentSkeleton } from "../_shared/legal-consent";

import { TechnicianSignupForm } from "./signup-form";

// P03 : inscription d'un technicien indépendant (docs/web/pages-communes.md ; F02, F10).

export const metadata: Metadata = {
  title: "Créer un compte technicien",
};

export default function TechnicianSignupPage() {
  return (
    <>
      <SiteHeader />
      <main
        id="contenu"
        className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:pt-16"
      >
        <div className="mx-auto w-full max-w-lg">
          <Link
            href="/inscription"
            className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm text-muted-foreground hover:text-foreground hover:underline"
          >
            Inscription
          </Link>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">
            Créer un compte technicien
          </h1>
          <p className="mt-2 text-muted-foreground">
            Trois étapes : vous, votre entreprise, puis vos justificatifs. Votre
            dossier est vérifié par l&apos;administration avant votre première
            mission.
          </p>

          <div className="mt-10">
            <TechnicianSignupForm
              legalConsent={
                <Suspense fallback={<LegalConsentSkeleton />}>
                  <LegalConsent />
                </Suspense>
              }
            />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
