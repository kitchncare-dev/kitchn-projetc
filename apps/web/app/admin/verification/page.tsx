import type { Metadata } from "next";
import { Suspense } from "react";

import { EntryMain } from "@/components/site/entry-page";

import { MfaVerify } from "./mfa-verify";

// A02 : code du second facteur (F06). proxy.ts y envoie tant que la session n'est pas validée.

export const metadata: Metadata = { title: "Vérification" };

export default function VerificationPage() {
  return (
    <EntryMain title="Vérification" intro={<p>Saisissez le code affiché par votre application d&apos;authentification.</p>}>
      <Suspense fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-md bg-muted" />}>
        <MfaVerify />
      </Suspense>
    </EntryMain>
  );
}
