import type { Metadata } from "next";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { CatalogTabs } from "@/components/admin/catalog-tabs";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { RowList } from "@/components/ui/row-list";
import { fetchAttributeDefinitions } from "@/lib/admin/catalog-server";
import { requirePlatform } from "@/lib/admin/guard";

import { DefinitionRow, NewDefinition } from "./definition-forms";

// A33 : caractéristiques des équipements (docs/web/pages-admin.md, F07). Chaque type en choisit dans A31.

export const metadata: Metadata = { title: "Caractéristiques" };

async function DefinitionsView() {
  const session = await requirePlatform("admin:catalog.manage");
  const definitions = await fetchAttributeDefinitions(session.accessToken);
  if (!definitions)
    return (
      <>
        <Fronton back={<AdminBack top />} title="Catalogue" tabs={<CatalogTabs current="caracteristiques" />} />
        <PageBody>
          <Notice tone="warning">Catalogue indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const sorted = [...definitions].sort((a, b) => a.label.localeCompare(b.label, "fr"));
  return (
    <>
      <Fronton back={<AdminBack top />} title="Catalogue" tabs={<CatalogTabs current="caracteristiques" />} />
      <PageBody className="gap-6">
        <p className="max-w-prose text-muted-foreground">
          Ce que l&apos;on demande au restaurateur quand il ajoute un équipement. Chaque type de produit choisit les siennes.
        </p>
        <NewDefinition />
        {sorted.length === 0 ? (
          <EmptyState title="Aucune caractéristique">Ajoutez-en une, puis choisissez-la dans un type de produit.</EmptyState>
        ) : (
          <RowList>
            {sorted.map((definition) => (
              <DefinitionRow key={`${definition.id}-${definition.label}-${definition.unit}-${definition.allowed_values?.join("|")}`} definition={definition} />
            ))}
          </RowList>
        )}
      </PageBody>
    </>
  );
}

export default function DefinitionsPage() {
  return (
    <AdminPage title="Catalogue" permission="admin:catalog.manage" tabs>
      <DefinitionsView />
    </AdminPage>
  );
}
