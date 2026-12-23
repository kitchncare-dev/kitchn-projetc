import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";

import { TeamUnavailable } from "@/components/technician/team-unavailable";
import { fetchOwnSpareParts } from "@/lib/spare-parts/server";
import { sellsSpareParts } from "@/lib/spare-parts/types";
import { getTechnicianContext } from "@/lib/technician/context";

import { ManageView } from "./manage-view";

// Pièces du service technique d'un CHR (F31) : le propriétaire les propose, les modifie et les retire quand elles
// partent. Visibles de tout utilisateur connecté une fois le dossier accepté.

export const metadata: Metadata = { title: "Mes pièces" };

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value) ?? "";

async function Manage({ searchParams }: { searchParams: PageProps<"/technicien/pieces/gerer">["searchParams"] }) {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session, organization } = context;
  if (!sellsSpareParts(organization)) notFound();
  const params = await searchParams;
  const q = one(params.q).trim().slice(0, 100);
  const parsed = Number.parseInt(one(params.page), 10);
  const page = Number.isInteger(parsed) && parsed > 0 ? Math.min(parsed, 500) : 1;
  const own = await fetchOwnSpareParts(session.accessToken, organization.id, { q: q || undefined, page });
  if (!own) return <TeamUnavailable what="Vos pièces" />;
  // Coordonnées et lieu de retrait repris de la dernière pièce : on les ressaisit rarement
  const last =
    own.items[0] ??
    (q || page > 1
      ? (await fetchOwnSpareParts(session.accessToken, organization.id, { limit: 1 }))?.items[0]
      : undefined);
  return (
    <ManageView
      organizationId={organization.id}
      parts={own.items}
      total={own.total}
      query={{ q, page }}
      visible={own.visible}
      defaults={{
        contact_name: last?.contact_name ?? `${session.me.first_name} ${session.me.last_name}`,
        contact_phone: last?.contact_phone ?? "",
        address_line1: last?.address_line1 ?? "",
        postal_code: last?.postal_code ?? "",
        city: last?.city ?? "",
      }}
    />
  );
}

function ManageSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-48 animate-pulse rounded-xl bg-muted" />
      <div className="h-96 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

export default function ManagePartsPage({ searchParams }: PageProps<"/technicien/pieces/gerer">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Mes pièces</h1>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Les pièces de votre stock que vous pouvez céder. Les techniciens les trouvent et vous appellent : rien
          n&apos;est réservé ni payé sur la plateforme.
        </p>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/technicien/pieces/import" className="font-medium text-primary underline underline-offset-4">
            Importer un fichier ou synchroniser
          </Link>
          <Link href="/technicien/pieces" className="font-medium text-primary underline underline-offset-4">
            Chercher une pièce
          </Link>
        </div>
        <div className="mt-8">
          <Suspense fallback={<ManageSkeleton />}>
            <Manage searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
