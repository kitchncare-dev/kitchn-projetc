import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { TechnicianSignupForm } from "@/app/(public)/inscription/technicien/signup-form";
import { EntryMain } from "@/components/site/entry-page";
import { BackLink, FormSkeleton } from "@/components/ui/fronton";
import { getSessionContext } from "@/lib/session/context";
import { WELCOME } from "@/lib/session/spaces";

// P10, « Je suis technicien » : entreprise et dossier (POST /v1/me/technician-profile), puis justificatifs, avec le
// formulaire de l'inscription (P03) qui commence à l'étape de l'entreprise.

export const metadata: Metadata = { title: "Créer votre espace technicien" };

async function TechnicianWelcome() {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(WELCOME)}`);
  // Documents à accepter d'abord ; une personne qui a déjà une organisation va dans son espace.
  if (session.me.pending_legal_document_ids.length > 0) redirect(WELCOME);
  if (session.organizations.length > 0) redirect("/");
  const { first_name, last_name, email } = session.me;
  return <TechnicianSignupForm legalConsent={null} account={{ first_name, last_name, email }} />;
}

export default function TechnicianWelcomePage() {
  return (
    <EntryMain
      back={<BackLink href={WELCOME}>Premiers pas</BackLink>}
      title="Créer votre espace technicien"
      intro={<p>Votre compte est prêt. Il reste deux étapes : votre entreprise, puis vos justificatifs.</p>}
    >
      <Suspense fallback={<FormSkeleton />}>
        <TechnicianWelcome />
      </Suspense>
    </EntryMain>
  );
}
