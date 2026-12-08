import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { fetchMfaStatus } from "@/lib/admin/platform-server";
import { getSessionContext } from "@/lib/session/context";

import { MfaSetup } from "./mfa-setup";

// A01 : second facteur (F06). proxy.ts y envoie tant qu'il n'est pas activé.

export const metadata: Metadata = { title: "Second facteur" };

async function SecurityView() {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà répondu 404
  const status = await fetchMfaStatus(session.accessToken);
  if (!status) return null;
  if (!status.enabled) return <MfaSetup />;
  return (
    <div className="flex flex-col gap-4">
      <p>Le second facteur est activé.</p>
      <Link href="/admin" className="font-medium underline underline-offset-4">
        Retour à l&apos;administration
      </Link>
    </div>
  );
}

export default function SecurityPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-md">
        <h1 className="text-3xl font-semibold tracking-tight">Second facteur</h1>
        <div className="mt-6">
          <Suspense fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-md bg-muted" />}>
            <SecurityView />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
