import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { SparePartPhoto } from "@/components/spare-parts/spare-part-cards";
import { PartLocation } from "@/components/spare-parts/part-location";
import { RetryButton } from "@/components/spare-parts/retry-button";
import { readSparePartQuery, sparePartQuerySuffix } from "@/components/spare-parts/spare-part-search";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink, Fronton, FrontonSkeleton, PageBody } from "@/components/ui/fronton";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { fetchSparePart } from "@/lib/spare-parts/server";
import { CONDITION_LABEL } from "@/lib/spare-parts/types";
import { getTechnicianContext } from "@/lib/technician/context";

// Fiche d'une pièce détachée (F31, onglet « Pièces » du technicien) : photo, caractéristiques, lieu de retrait.
// Le retour garde la recherche d'où l'on vient (`?q=`, `?tri=`, `?page=`).

export const metadata: Metadata = { title: "Pièce détachée" };

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

async function Detail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: PageProps<"/technicien/pieces/[id]">["searchParams"];
}) {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { id } = await params;
  const part = await fetchSparePart(context.session.accessToken, id);
  if (part === "not_found") notFound();
  const back = (
    <BackLink href={`/technicien/pieces${sparePartQuerySuffix(readSparePartQuery(await searchParams))}`}>
      Retour aux pièces
    </BackLink>
  );
  if (!part)
    return (
      <>
        <Fronton back={back} title="Pièce détachée" />
        <PageBody>
          <EmptyState title="Pièce indisponible" action={<RetryButton />}>
            Le chargement a échoué. Réessayez dans un instant.
          </EmptyState>
        </PageBody>
      </>
    );


  return (
    <>
      <Fronton
        back={back}
        title={part.name}
        meta={[part.brand, part.reference ? `Réf. ${part.reference}` : null].filter(Boolean).join(" · ") || undefined}
      >
        <p className="font-heading text-3xl font-extrabold tabular-nums">
          {part.price_cents !== null ? euros.format(part.price_cents / 100) : "Prix à demander"}
        </p>
      </Fronton>
      <PageBody>
        <div className="flex flex-col gap-10 md:grid md:grid-cols-2 md:items-start md:gap-12">
          <SparePartPhoto part={part} size="detail" />
          <div className="flex flex-col gap-10">
            <PartLocation part={part} />
            <Panel id="specs-title" title="Caractéristiques">
              <Plate
                items={[
                  { label: "État", value: CONDITION_LABEL[part.condition] },
                  { label: "En stock", value: String(part.quantity) },
                  part.equipment_type && { label: "Équipement", value: part.equipment_type.name, wide: true },
                  { label: "Proposée par", value: part.seller_name, wide: true },
                  { label: "Mise à jour", value: dayFormat.format(new Date(part.updated_at)), wide: true },
                ]}
              />
              {part.description ? <p className="max-w-prose whitespace-pre-line">{part.description}</p> : null}
            </Panel>
          </div>
        </div>
      </PageBody>
    </>
  );
}

export default function SparePartPage({ params, searchParams }: PageProps<"/technicien/pieces/[id]">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton />
            <PageBody>
              <div aria-hidden="true" className="aspect-[4/3] animate-pulse rounded-xl bg-muted md:w-1/2" />
            </PageBody>
          </>
        }
      >
        <Detail params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
