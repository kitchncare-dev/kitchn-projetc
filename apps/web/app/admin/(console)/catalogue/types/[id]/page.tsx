import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminRecord } from "@/components/admin/admin-page";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { categoryTree } from "@/lib/admin/catalog";
import { fetchAttributeDefinitions, fetchCategories, fetchType } from "@/lib/admin/catalog-server";
import { requirePlatform } from "@/lib/admin/guard";
import { safeId } from "@/lib/customer/equipment-server";
import { } from "@/lib/customer/equipment";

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
  if (!categories || !definitions)
    return (
      <>
        <Fronton back={<AdminBack />} title={type.name} />
        <PageBody>
          <Notice tone="warning">Catalogue indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const options = categoryTree(categories).map((category) => ({
    value: category.id,
    label: `${"— ".repeat(category.depth)}${category.name}${category.is_active ? "" : " (désactivée)"}`,
  }));

  return (
    <>
      <Fronton
        back={<AdminBack />}
        title={type.name}
        meta={type.category_path.map((step) => step.name).join(" › ")}
        status={type.is_active ? null : <Status tone="off">Désactivé : n&apos;est plus proposé à l&apos;ajout d&apos;un équipement</Status>}
        lead={<EquipmentIcon name={type.name} className="size-14" />}
      />
      <PageBody className="gap-12">
        <TypeEditor
          key={`${type.name}-${type.category_id}-${type.is_active}-${type.description ?? ""}`}
          typeId={type.id}
          initial={{ category_id: type.category_id, name: type.name, description: type.description ?? "", is_active: type.is_active }}
          categories={options}
        />
        <AttributesEditor
          key={type.attributes.map((attribute) => `${attribute.id}:${attribute.is_required}`).join("|")}
          typeId={type.id}
          initial={[...type.attributes]
            .sort((a, b) => a.position - b.position)
            .map((attribute) => ({ definition: attribute, is_required: attribute.is_required }))}
          definitions={definitions}
        />
      </PageBody>
    </>
  );
}

export default function TypePage({ params }: PageProps<"/admin/catalogue/types/[id]">) {
  return (
    <AdminRecord>
      <TypeView params={params} />
    </AdminRecord>
  );
}
