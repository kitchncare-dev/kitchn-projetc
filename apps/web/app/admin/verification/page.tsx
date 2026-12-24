import type { Metadata } from "next";
import { Suspense } from "react";

import { MfaVerify } from "./mfa-verify";

// A02 : code du second facteur (F06). proxy.ts y envoie tant que la session n'est pas validée.

export const metadata: Metadata = { title: "Vérification" };

export default function VerificationPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-3xl font-semibold tracking-tight">Vérification</h1>
        <div className="mt-6">
          <Suspense fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-md bg-muted" />}>
            <MfaVerify />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
