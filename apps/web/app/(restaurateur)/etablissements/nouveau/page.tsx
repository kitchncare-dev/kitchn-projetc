import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EMPTY_ESTABLISHMENT } from "@/lib/customer/establishments";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { BackLink } from "../back-link";
import { EstablishmentForm } from "../establishment-form";

// R21 : création d'un établissement (F04). Ensuite : sa fiche.

export const metadata: Metadata = { title: "Nouvel établissement" };

async function Form() {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  if (!organization.permissions.includes("establishment.create")) notFound();
  return <EstablishmentForm initial={EMPTY_ESTABLISHMENT} />;
}

export default function NewEstablishmentPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <BackLink href="/etablissements">Établissements</BackLink>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Nouvel établissement</h1>
        <div className="mt-8">
          <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-md bg-muted" />}>
            <Form />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
