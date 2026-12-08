import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { fetchAttributeDefinitions } from "@/lib/admin/catalog-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";

import { DefinitionRow, NewDefinition } from "./definition-forms";

// A33 : caractéristiques des équipements (docs/web/pages-admin.md, F07). Chaque type en choisit dans A31.

export const metadata: Metadata = { title: "Caractéristiques" };

async function DefinitionsView() {
  const session = await requirePlatform("admin:catalog.manage");
  const definitions = await fetchAttributeDefinitions(session.accessToken);
  if (!definitions) return <p className="text-muted-foreground">Caractéristiques indisponibles. Rechargez la page dans un instant.</p>;
  const sorted = [...definitions].sort((a, b) => a.label.localeCompare(b.label, "fr"));
  return (
    <div className="flex flex-col gap-6">
      {sorted.length === 0 ? (
        <p className="text-muted-foreground">Aucune caractéristique. Ajoutez-en une, puis choisissez-la dans un type de produit.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {sorted.map((definition) => (
            <DefinitionRow key={`${definition.id}-${definition.label}-${definition.unit}-${definition.allowed_values?.join("|")}`} definition={definition} />
          ))}
        </ul>
      )}
      <NewDefinition />
    </div>
  );
}

export default function DefinitionsPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <AdminBackLink href="/admin/catalogue">Catalogue</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:catalog.manage">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Caractéristiques</h1>
            <p className="mt-2 text-muted-foreground">Communes à tous les types ; chaque type choisit les siennes.</p>
            <div className="mt-8">
              <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-md bg-muted" />}>
                <DefinitionsView />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
