import { Suspense } from "react";
import type { Metadata } from "next";

import { EntryPage } from "@/components/site/entry-page";
import { BackLink } from "@/components/ui/fronton";

import { LegalConsent, LegalConsentSkeleton } from "../_shared/legal-consent";
import { CustomerSignupForm } from "./signup-form";

// P03 : inscription d'un restaurateur (docs/web/pages-communes.md, F02 et F04).

export const metadata: Metadata = {
  title: "Créer un compte restaurateur",
};

export default function CustomerSignupPage() {
  return (
    <EntryPage
      back={<BackLink href="/inscription">Créer un compte</BackLink>}
      title="Compte restaurateur"
      intro={<p>Trois étapes : vous, votre entreprise, puis l&apos;établissement où ont lieu les interventions.</p>}
    >
      <CustomerSignupForm
        legalConsent={
          <Suspense fallback={<LegalConsentSkeleton />}>
            <LegalConsent />
          </Suspense>
        }
      />
    </EntryPage>
  );
}
