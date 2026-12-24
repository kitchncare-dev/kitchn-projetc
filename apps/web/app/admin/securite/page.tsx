import type { Metadata } from "next";
import { Suspense } from "react";

import { EntryMain } from "@/components/site/entry-page";
import { BackLink } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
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
    <Notice tone="success" title="Le second facteur est activé.">
      Un code de votre application d&apos;authentification est demandé à chaque connexion à l&apos;administration.
    </Notice>
  );
}

/** Retour vers le compte, une fois le second facteur activé : avant, l'administration renvoie ici. */
async function SecurityBack() {
  const session = await getSessionContext();
  const status = session ? await fetchMfaStatus(session.accessToken) : null;
  return status?.enabled ? <BackLink href="/admin/compte">Mon compte</BackLink> : null;
}

export default function SecurityPage() {
  return (
    <EntryMain
      back={
        <Suspense fallback={null}>
          <SecurityBack />
        </Suspense>
      }
      title="Second facteur"
      intro={<p>Obligatoire pour l&apos;administration. Il faut une application d&apos;authentification sur votre téléphone.</p>}
    >
      <Suspense fallback={<div aria-hidden="true" className="h-40 animate-pulse rounded-md bg-muted" />}>
        <SecurityView />
      </Suspense>
    </EntryMain>
  );
}
