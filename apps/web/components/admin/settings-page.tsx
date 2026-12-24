import type { ReactNode } from "react";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { FormSkeleton, Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { dateTimeFormat } from "@/lib/quote";

// Gabarit des pages de paramètres versionnés (A40 à A43) : la version en vigueur est dans le fronton, le formulaire
// dessous prépare la suivante.

export function SettingsPage({ title, permission, children }: { title: string; permission: string; children: ReactNode }) {
  return (
    <AdminPage title={title} permission={permission} fallback={<FormSkeleton fields={5} />}>
      {children}
    </AdminPage>
  );
}

/** `current` absent : paramètres illisibles pour le moment. */
export function SettingsView({
  title,
  current,
  children,
}: {
  title: string;
  current: { version: number; created_at: string } | null | undefined;
  children?: ReactNode;
}) {
  return (
    <>
      <Fronton
        back={<AdminBack />}
        title={title}
        meta={current ? `Version ${current.version}, en vigueur depuis le ${dateTimeFormat.format(new Date(current.created_at))}` : undefined}
      />
      <PageBody>
        {current ? children : <Notice tone="warning">Paramètres indisponibles. Rechargez la page dans un instant.</Notice>}
      </PageBody>
    </>
  );
}
