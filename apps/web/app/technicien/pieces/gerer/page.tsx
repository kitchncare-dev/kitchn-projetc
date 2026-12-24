import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { Plus } from "lucide-react";

import { PartsTabs } from "@/components/spare-parts/parts-tabs";
import { TeamUnavailable } from "@/components/technician/team-unavailable";
import { buttonVariants } from "@/components/ui/button-variants";
import { Fronton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { fetchPickup } from "@/lib/spare-parts/pickup-server";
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
  const [own, pickup] = await Promise.all([
    fetchOwnSpareParts(session.accessToken, organization.id, { q: q || undefined, page }),
    fetchPickup(session, organization),
  ]);
  if (!own) return <TeamUnavailable what="Vos pièces" />;
  return (
    <ManageView
      organizationId={organization.id}
      parts={own.items}
      total={own.total}
      query={{ q, page }}
      visible={own.visible}
      places={pickup.places}
      defaults={pickup.defaults}
    />
  );
}

export default function ManagePartsPage({ searchParams }: PageProps<"/technicien/pieces/gerer">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton
        title="Pièces détachées"
        meta="Votre stock à céder. Rien n’est réservé ni payé ici : on vous appelle."
        action={
          <>
            <a href="#new-part-title" className={buttonVariants({ size: "touch" })}>
              <Plus aria-hidden="true" />
              Ajouter une pièce
            </a>
            <Link href="/technicien/pieces/import" className={buttonVariants({ variant: "outline", size: "touch" })}>
              Importer un fichier
            </Link>
          </>
        }
        tabs={<PartsTabs current="manage" />}
      />
      <PageBody>
        <Suspense fallback={<RowsSkeleton />}>
          <Manage searchParams={searchParams} />
        </Suspense>
      </PageBody>
    </main>
  );
}
