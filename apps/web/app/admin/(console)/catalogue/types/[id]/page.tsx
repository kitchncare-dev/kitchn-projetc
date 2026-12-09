import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { Section } from "@/components/admin/detail";
import { categoryTree } from "@/lib/admin/catalog";
import { fetchAttributeDefinitions, fetchCategories, fetchType } from "@/lib/admin/catalog-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { safeId } from "@/lib/customer/equipment-server";
import { THERMAL_LABEL } from "@/lib/customer/equipment";

import { AttributesEditor, TypeEditor } from "./type-forms";

// A31 : un type de produit (docs/web/pages-admin.md, F07) : nom, catégorie, état, puis ses caractéristiques
// dans l'ordre d'affichage (obligatoires ou non). Les caractéristiques se créent dans A33.

export const metadata: Metadata = { title: "Type de produit" };

async function TypeView({ params }: { params: Promise<{ id: string }> }) {
  const session = await requirePlatform("admin:catalog.manage");
  const id = safeId((await params).id);
  if (!id) notFound();
  const [type, categories, definitions] = await Promise.all([
    fetchType(session.accessToken, id),
    fetchCategories(session.accessToken),
    fetchAttributeDefinitions(session.accessToken),
  ]);
  if (type === null) return null; // session perdue
  if (!type) notFound();
  if (!categories || !definitions) return <p className="text-muted-foreground">Catalogue indisponible. Rechargez la page dans un instant.</p>;
  const options = categoryTree(categories).map((category) => ({
    value: category.id,
    label: `${"— ".repeat(category.depth)}${category.name}${category.is_active ? "" : " (désactivée)"}`,
  }));

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">{type.name}</h1>
        <p className="mt-2 text-muted-foreground">
          {THERMAL_LABEL[type.thermal_class]} · {type.category_path.map((step) => step.name).join(" › ")}
          {type.is_active ? "" : " · désactivé"}
        </p>
      </div>

      <Section id="type-title" title="Type">
        <TypeEditor
          key={`${type.name}-${type.category_id}-${type.is_active}-${type.description ?? ""}`}
          typeId={type.id}
          initial={{ category_id: type.category_id, name: type.name, description: type.description ?? "", is_active: type.is_active }}
          categories={options}
        />
      </Section>

      <Section id="attributes-title" title="Caractéristiques">
        <p className="text-sm text-muted-foreground">
          Demandées à l&apos;ajout d&apos;un équipement de ce type, dans cet ordre. Elles se créent et se modifient dans la page{" "}
          <Link href="/admin/catalogue/caracteristiques" className="font-medium underline underline-offset-4">
            Caractéristiques
          </Link>
          .
        </p>
        <AttributesEditor
          key={type.attributes.map((attribute) => `${attribute.id}:${attribute.is_required}`).join("|")}
          typeId={type.id}
          initial={[...type.attributes]
            .sort((a, b) => a.position - b.position)
            .map((attribute) => ({ definition: attribute, is_required: attribute.is_required }))}
          definitions={definitions}
        />
      </Section>
    </div>
  );
}

export default function TypePage({ params }: PageProps<"/admin/catalogue/types/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<div aria-hidden="true" className="h-5 w-24 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:catalog.manage">
            <AdminBackLink href="/admin/catalogue">Catalogue</AdminBackLink>
          </PlatformGate>
        </Suspense>
        <div className="mt-2">
          <Suspense
            fallback={
              <div aria-hidden="true" className="flex flex-col gap-6">
                <div className="h-9 w-2/3 animate-pulse rounded-md bg-muted" />
                <div className="h-96 animate-pulse rounded-md bg-muted" />
              </div>
            }
          >
            <TypeView params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
