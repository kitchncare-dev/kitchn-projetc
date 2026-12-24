import type { Metadata } from "next";
import { Suspense } from "react";

import { EntryPage } from "@/components/site/entry-page";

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
    <EntryPage title="Nouveau mot de passe" intro={<p>Il remplacera l&apos;ancien sur tous vos appareils.</p>}>
      <Suspense fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-md bg-muted" />}>
        <ResetPasswordForm />
      </Suspense>
    </EntryPage>
  );
}
