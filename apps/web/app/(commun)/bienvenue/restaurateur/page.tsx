import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { CustomerSignupForm } from "@/app/(public)/inscription/restaurateur/signup-form";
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

function FormSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-6">
      <span className="sr-only">Chargement du formulaire</span>
      <span className="h-1 w-full animate-pulse rounded-full bg-muted" />
      <span className="h-8 w-1/2 animate-pulse rounded-md bg-muted" />
      {[0, 1, 2].map((index) => (
        <span key={index} className="h-16 w-full animate-pulse rounded-md bg-muted" />
      ))}
    </div>
  );
}

export default function CustomerWelcomePage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:pt-16">
      <div className="mx-auto w-full max-w-lg">
        <Link
          href={WELCOME}
          className="-ml-1 inline-flex min-h-11 items-center px-1 text-sm text-muted-foreground hover:text-foreground hover:underline"
        >
          Premiers pas
        </Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight">Créer votre espace restaurateur</h1>
        <p className="mt-2 text-muted-foreground">
          Votre compte est prêt. Il reste deux étapes : votre entreprise, puis l&apos;établissement où ont lieu les interventions.
        </p>
        <div className="mt-10">
          <Suspense fallback={<FormSkeleton />}>
            <CustomerWelcome />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
