import type { Metadata } from "next";
import { establishmentKindLabel } from "@/lib/customer/establishment-kinds";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ArrowRight, ChevronLeft } from "lucide-react";

import { EquipmentFacts } from "@/components/technician/equipment-facts";
import { buttonVariants } from "@/components/ui/button-variants";
import { getOnlineStatus, getTechnicianContext } from "@/lib/technician/context";
import {
  OFFER_STATUS_LABEL,
  dateTimeFormat,
  formatCents,
  urgencyText,
} from "@/lib/technician/offers";
import { fetchOffer } from "@/lib/technician/offers-server";
import { cn } from "@/lib/utils";

import { OfferResponse } from "./offer-response";
import { Panel } from "@/components/ui/panel";

// T11 : détail d'une proposition (ville seulement ; adresse et contact après acceptation, règle de l'API).

export const metadata: Metadata = { title: "Proposition" };

async function OfferDetail({ params }: { params: Promise<{ id: string }> }) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const { id } = await params;
  const [offer, online] = await Promise.all([
    fetchOffer(context.session.accessToken, id),
    getOnlineStatus(context.session.accessToken),
  ]);
  if (offer === null) return null;
  if (offer === undefined) notFound();
  const pending = offer.status === "PENDING";
  const facts: [string, string][] = [
    ...(establishmentKindLabel(offer.place.kind)
      ? ([["Type de lieu", establishmentKindLabel(offer.place.kind) ?? ""]] as [string, string][])
      : []),
    ["Lieu", `${offer.place.city} (${offer.place.postal_code})${offer.distance_km !== null ? ` · à ${Math.round(offer.distance_km)} km` : ""}`],
    ["Délai", urgencyText(offer.urgency, offer.scheduled_for)],
    ["Vous percevez pour le déplacement", formatCents(offer.technician_fee_cents ?? offer.travel_fee_cents, offer.currency)],
    ["Reçue le", dateTimeFormat.format(new Date(offer.offered_at))],
  ];

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <p className={cn("text-sm font-medium", pending ? "text-primary" : "text-muted-foreground")}>
          {OFFER_STATUS_LABEL[offer.status]}
          {offer.responded_at && !pending ? ` le ${dateTimeFormat.format(new Date(offer.responded_at))}` : ""}
        </p>
        {offer.price_increased && pending ? (
          <p className="border-l-2 border-primary pl-3 text-sm">
            Le client a accepté d&apos;augmenter les frais de déplacement pour trouver un technicien.
          </p>
        ) : null}
      </div>

      {offer.assignment_id ? (
        <Link
          href={`/technicien/affectations/${encodeURIComponent(offer.assignment_id)}`}
          className={buttonVariants({ size: "touch", className: "w-full justify-between px-5 sm:w-fit sm:gap-6" })}
        >
          Voir la fiche de mission
          <ArrowRight aria-hidden="true" className="size-5" />
        </Link>
      ) : null}

      <dl className="divide-y divide-border border-y border-border">
        {facts.map(([label, value]) => (
          <div key={label} className="flex flex-col gap-0.5 py-3 sm:flex-row sm:gap-6">
            <dt className="text-sm text-muted-foreground sm:w-48 sm:shrink-0">{label}</dt>
            <dd className={label === "Vous percevez pour le déplacement" ? "font-semibold tabular-nums" : undefined}>{value}</dd>
          </div>
        ))}
      </dl>

      <Panel id="problem-title" title="Panne décrite par le client">
        <p className="whitespace-pre-line">{offer.description}</p>
      </Panel>

      <section aria-labelledby="equipment-title" className="flex flex-col gap-2">
        <h2 id="equipment-title" className="sr-only">
          Équipement
        </h2>
        <EquipmentFacts equipment={offer.equipment} />
      </section>

      {pending ? (
        <p className="text-sm text-muted-foreground">
          L&apos;adresse exacte et le contact sur place s&apos;affichent une fois la demande acceptée.
        </p>
      ) : null}

      <OfferResponse
        offerId={offer.id}
        canAccept={offer.allowed_actions.includes("accept")}
        canDecline={offer.allowed_actions.includes("decline")}
        initialOnline={online}
      />
    </div>
  );
}

function DetailSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-5 w-1/3 animate-pulse rounded-md bg-muted" />
      <div className="h-48 animate-pulse rounded-md bg-muted" />
      <div className="h-24 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function OfferPage({ params }: PageProps<"/technicien/propositions/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/technicien/propositions"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Propositions
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Proposition d&apos;intervention</h1>
        <div className="mt-6">
          <Suspense fallback={<DetailSkeleton />}>
            <OfferDetail params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
