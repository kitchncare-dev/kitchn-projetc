import { Suspense } from "react";
import type { Metadata } from "next";

import { EntryPage } from "@/components/site/entry-page";
import { BackLink } from "@/components/ui/fronton";

import { LegalConsent, LegalConsentSkeleton } from "../_shared/legal-consent";

import { TechnicianSignupForm } from "./signup-form";

// P03 : inscription d'un technicien indépendant (docs/web/pages-communes.md ; F02, F10).

export const metadata: Metadata = {
  title: "Créer un compte technicien",
};

export default function TechnicianSignupPage() {
  return (
    <EntryPage
      back={<BackLink href="/inscription">Créer un compte</BackLink>}
      title="Compte technicien"
      intro={<p>Trois étapes : vous, votre entreprise, puis vos justificatifs. L&apos;administration vérifie votre dossier avant votre première mission.</p>}
    >
      <TechnicianSignupForm
        legalConsent={
          <Suspense fallback={<LegalConsentSkeleton />}>
            <LegalConsent />
          </Suspense>
        }
      />
    </EntryPage>
  );
}
