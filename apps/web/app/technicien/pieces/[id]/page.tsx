import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";

import { SparePartPhoto } from "@/components/spare-parts/spare-part-cards";
import { PartLocation } from "@/components/spare-parts/part-location";
import { RetryButton } from "@/components/spare-parts/retry-button";
import { readSparePartQuery, sparePartQuerySuffix } from "@/components/spare-parts/spare-part-search";
import { StatusPill } from "@/components/ui/status-pill";
import { fetchSparePart } from "@/lib/spare-parts/server";
import { CONDITION_LABEL } from "@/lib/spare-parts/types";
import { getTechnicianContext } from "@/lib/technician/context";

// Fiche d'une pièce détachée (F31, onglet « Pièces » du technicien) : photo, caractéristiques, lieu de retrait.
// Le retour garde la recherche d'où l'on vient (`?q=`, `?departement=`, `?page=`).

export const metadata: Metadata = { title: "Pièce détachée" };

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const dayFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

async function Detail({ params }: { params: Promise<{ id: string }> }) {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { id } = await params;
  const part = await fetchSparePart(context.session.accessToken, id);
  if (part === "not_found") notFound();
  if (!part)
    return (
      <div role="alert" className="flex flex-col items-start gap-3">
        <p>Cette pièce ne peut pas être affichée pour le moment.</p>
        <RetryButton />
      </div>
    );

  const specs: { label: string; value: string }[] = [
    { label: "État", value: CONDITION_LABEL[part.condition] },
    { label: "Quantité disponible", value: String(part.quantity) },
    part.brand ? { label: "Marque", value: part.brand } : null,
    part.reference ? { label: "Référence", value: part.reference } : null,
    part.equipment_type ? { label: "Équipement", value: part.equipment_type.name } : null,
    {
      label: "Prix indicatif",
      value: part.price_cents !== null ? euros.format(part.price_cents / 100) : "À demander au CHR",
    },
    { label: "Proposée par", value: part.seller_name },
    { label: "Mise à jour", value: dayFormat.format(new Date(part.updated_at)) },
  ].filter((spec): spec is { label: string; value: string } => spec !== null);

  return (
    <div className="flex flex-col gap-8 md:grid md:grid-cols-2 md:items-start md:gap-10">
      <SparePartPhoto part={part} size="detail" />
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <h1 className="text-3xl font-bold tracking-tight text-balance">{part.name}</h1>
          <p className="text-2xl font-semibold tabular-nums">
            {part.price_cents !== null ? (
              euros.format(part.price_cents / 100)
            ) : (
              <span className="text-base font-normal text-muted-foreground">Prix à demander</span>
            )}
          </p>
          <div className="flex flex-wrap gap-2">
            <StatusPill>{CONDITION_LABEL[part.condition]}</StatusPill>
            <StatusPill>{part.quantity} en stock</StatusPill>
          </div>
        </div>

        <PartLocation part={part} />

        <section aria-labelledby="specs-title" className="flex flex-col gap-3">
          <h2 id="specs-title" className="text-xl font-semibold">
            Caractéristiques
          </h2>
          <dl className="divide-y divide-border border-y border-border">
            {specs.map((spec) => (
              <div key={spec.label} className="flex justify-between gap-4 py-3">
                <dt className="text-muted-foreground">{spec.label}</dt>
                <dd className="text-right font-medium tabular-nums">{spec.value}</dd>
              </div>
            ))}
          </dl>
          {part.description ? <p className="max-w-prose whitespace-pre-line">{part.description}</p> : null}
        </section>
      </div>
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-8 md:grid md:grid-cols-2 md:gap-10">
      <div className="aspect-[4/3] animate-pulse rounded-xl bg-muted" />
      <div className="flex flex-col gap-4">
        <div className="h-9 w-3/4 animate-pulse rounded-md bg-muted" />
        <div className="h-8 w-24 animate-pulse rounded-md bg-muted" />
        <div className="h-12 animate-pulse rounded-md bg-muted" />
        <div className="h-40 animate-pulse rounded-md bg-muted" />
      </div>
    </div>
  );
}

async function Back({ searchParams }: { searchParams: PageProps<"/technicien/pieces/[id]">["searchParams"] }) {
  const back = `/technicien/pieces${sparePartQuerySuffix(readSparePartQuery(await searchParams))}`;
  return (
    <Link
      href={back}
      className="-ml-2 inline-flex min-h-11 items-center gap-1 self-start rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <ChevronLeft aria-hidden="true" className="size-4" />
      Retour aux pièces
    </Link>
  );
}

export default function SparePartPage({ params, searchParams }: PageProps<"/technicien/pieces/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-10">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
        <Suspense fallback={<div className="h-11" />}>
          <Back searchParams={searchParams} />
        </Suspense>
        <Suspense fallback={<DetailSkeleton />}>
          <Detail params={params} />
        </Suspense>
      </div>
    </main>
  );
}
