import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { CustomerSignupForm } from "@/app/(public)/inscription/restaurateur/signup-form";
import { EntryMain } from "@/components/site/entry-page";
import { BackLink, FormSkeleton } from "@/components/ui/fronton";
import { getSessionContext } from "@/lib/session/context";
import { WELCOME } from "@/lib/session/spaces";

// P10, « Je suis restaurateur » : entreprise (POST /v1/organizations, type CUSTOMER) puis premier établissement,
// avec le formulaire de l'inscription (P03) qui commence à l'étape de l'entreprise. Le premier établissement est
// demandé ici : la page /etablissements/nouveau (R21) n'existe pas encore.

export const metadata: Metadata = { title: "Créer votre espace restaurateur" };

async function CustomerWelcome() {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(WELCOME)}`);
  // Documents à accepter d'abord ; une personne qui a déjà une organisation va dans son espace.
  if (session.me.pending_legal_document_ids.length > 0) redirect(WELCOME);
  if (session.organizations.length > 0) redirect("/");
  const { first_name, last_name, email } = session.me;
  return <CustomerSignupForm legalConsent={null} account={{ first_name, last_name, email }} />;
}

export default function CustomerWelcomePage() {
  return (
    <EntryMain
      back={<BackLink href={WELCOME}>Premiers pas</BackLink>}
      title="Créer votre espace restaurateur"
      intro={<p>Votre compte est prêt. Il reste deux étapes : votre entreprise, puis l&apos;établissement où ont lieu les interventions.</p>}
    >
      <Suspense fallback={<FormSkeleton />}>
        <CustomerWelcome />
      </Suspense>
    </EntryMain>
  );
}
