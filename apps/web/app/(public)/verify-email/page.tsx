import type { Metadata } from "next";
import { Suspense } from "react";

import { EntryPage } from "@/components/site/entry-page";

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
    <EntryPage title="Vérification de l'adresse e-mail">
      <Suspense fallback={<p className="text-muted-foreground">Vérification en cours…</p>}>
        <VerifyEmail />
      </Suspense>
    </EntryPage>
  );
}
