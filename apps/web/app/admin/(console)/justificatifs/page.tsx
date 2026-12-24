import type { Metadata } from "next";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { RowList } from "@/components/ui/row-list";
import { requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import { fetchDocumentTypes } from "@/lib/admin/technicians-server";

import { DocumentTypeRowEditor, NewDocumentType } from "./document-type-form";

// A22 : types de justificatifs demandés aux techniciens (docs/web/pages-admin.md, F10). Lecture avec
// `admin:technician.read`, modification avec `admin:technician.verify`.

export const metadata: Metadata = { title: "Justificatifs demandés" };

async function TypesView() {
  const session = await requirePlatform("admin:technician.read");
  const types = await fetchDocumentTypes(session.accessToken);
  if (!types)
    return (
      <>
        <Fronton back={<AdminBack />} title="Justificatifs demandés" />
        <PageBody>
          <Notice tone="warning">Liste indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const canEdit = can(session.platform, "admin:technician.verify");
  const sorted = [...types].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.position - b.position);
  return (
    <>
      <Fronton
        back={<AdminBack />}
        title="Justificatifs demandés"
        meta="Les pièces que chaque technicien dépose dans son dossier. Un changement vaut pour les dossiers suivants."
      />
      <PageBody className="gap-6">
        {canEdit ? <NewDocumentType /> : null}
        {sorted.length === 0 ? (
          <EmptyState title="Aucun type de justificatif" />
        ) : (
          <RowList>
            {sorted.map((type) => (
              <DocumentTypeRowEditor key={`${type.id}:${type.label}:${type.is_active}:${type.is_required}:${type.requires_expiry}`} type={type} canEdit={canEdit} />
            ))}
          </RowList>
        )}
      </PageBody>
    </>
  );
}

export default function DocumentTypesPage() {
  return (
    <AdminPage title="Justificatifs demandés" permission="admin:technician.read">
      <TypesView />
    </AdminPage>
  );
}
