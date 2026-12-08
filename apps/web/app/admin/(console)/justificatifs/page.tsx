import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";
import { fetchDocumentTypes } from "@/lib/admin/technicians-server";

import { DocumentTypeRowEditor, NewDocumentType } from "./document-type-form";

// A22 : types de justificatifs demandés aux techniciens (docs/web/pages-admin.md, F10). Lecture avec
// `admin:technician.read`, modification avec `admin:technician.verify`.

export const metadata: Metadata = { title: "Justificatifs" };

async function TypesView() {
  const session = await requirePlatform("admin:technician.read");
  const types = await fetchDocumentTypes(session.accessToken);
  if (!types) return <p className="text-muted-foreground">Liste indisponible.</p>;
  const canEdit = can(session.platform, "admin:technician.verify");
  const sorted = [...types].sort((a, b) => Number(b.is_active) - Number(a.is_active) || a.position - b.position);
  return (
    <div className="flex flex-col gap-6">
      {sorted.length === 0 ? (
        <p className="text-muted-foreground">Aucun type de justificatif.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {sorted.map((type) => (
            <DocumentTypeRowEditor key={`${type.id}:${type.label}:${type.is_active}:${type.is_required}:${type.requires_expiry}`} type={type} canEdit={canEdit} />
          ))}
        </ul>
      )}
      {canEdit ? <NewDocumentType /> : null}
    </div>
  );
}

export default function DocumentTypesPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<div aria-hidden="true" className="h-16 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:technician.read">
            <AdminBackLink href="/admin/techniciens">Techniciens</AdminBackLink>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Justificatifs</h1>
            <div className="mt-8">
              <Suspense fallback={<div aria-hidden="true" className="h-72 animate-pulse rounded-md bg-muted" />}>
                <TypesView />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
