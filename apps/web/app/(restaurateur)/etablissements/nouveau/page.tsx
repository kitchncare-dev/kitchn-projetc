import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { BackLink, FormSkeleton, Fronton, PageBody } from "@/components/ui/fronton";
import { EMPTY_ESTABLISHMENT } from "@/lib/customer/establishments";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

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
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton back={<BackLink href="/etablissements">Établissements</BackLink>} title="Nouvel établissement" />
      <PageBody>
        <Suspense fallback={<FormSkeleton />}>
          <Form />
        </Suspense>
      </PageBody>
    </main>
  );
}
