"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, TrendingUp } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import {
  OFFERS_PAGE_SIZE,
  OFFER_STATUS_LABEL,
  dateTimeFormat,
  equipmentName,
  formatCents,
  offersBffPath,
  offersKey,
  urgencyText,
  type Offer,
  type OffersPage,
} from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

// T10 : liste des propositions, branchée sur le cache client (ADR 0013) : lisible hors ligne, relue toutes les
// 30 secondes en attente (une proposition peut être prise par un autre technicien à tout moment).

function listHref(status: string, page = 1) {
  const params = new URLSearchParams();
  if (status !== "PENDING") params.set("statut", status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/technicien/propositions?${query}` : "/technicien/propositions";
}

const EMPTY: Record<string, { title: string; text: string }> = {
  PENDING: {
    title: "Aucune proposition en attente",
    text: "Les demandes de votre zone, pour vos compétences, apparaissent ici dès qu'un client les envoie. Vous êtes prévenu quand vous êtes en ligne.",
  },
  ACCEPTED: { title: "Aucune proposition acceptée", text: "Les demandes que vous acceptez deviennent des missions." },
  DECLINED: { title: "Aucune proposition déclinée", text: "Les propositions que vous refusez restent visibles ici." },
  TAKEN: { title: "Aucune proposition prise par un autre", text: "Quand un autre technicien accepte avant vous, la proposition apparaît ici." },
  EXPIRED: { title: "Aucune proposition expirée", text: "Les propositions restées sans réponse à temps apparaissent ici." },
};

export function OffersList({
  ownerId,
  status,
  page,
  initial,
}: {
  ownerId: string;
  status: Offer["status"];
  page: number;
  initial: OffersPage;
}) {
  const offline = useIsOffline();
  const query = useQuery({
    queryKey: offersKey(ownerId, status, page),
    queryFn: ({ signal }) => bffGet<OffersPage>(offersBffPath(status, page), signal),
    initialData: initial,
    initialDataUpdatedAt: initial.fetchedAt,
    refetchInterval: status === "PENDING" && !offline ? 30_000 : false,
  });
  const { items, total } = query.data;
  const pages = Math.max(1, Math.ceil(total / OFFERS_PAGE_SIZE));
  const stale = offline || query.isError;
  const empty = EMPTY[status] ?? EMPTY.PENDING;

  return (
    <>
      {stale ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : liste du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}. Une proposition a pu être prise depuis.
        </p>
      ) : null}

      {items.length === 0 ? (
        <div className="border-y border-border py-8">
          <h2 className="text-xl font-semibold">{empty.title}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">{empty.text}</p>
          {status === "PENDING" ? (
            <Link href="/technicien/profil" className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}>
              Vérifier mon profil
            </Link>
          ) : (
            <Link href="/technicien/propositions" className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}>
              Voir les propositions en attente
            </Link>
          )}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {total} proposition{total > 1 ? "s" : ""}
            {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
          </p>
          <ul className="divide-y divide-border border-y border-border">
            {items.map((offer) => (
              <OfferRow key={offer.id} offer={offer} />
            ))}
          </ul>
        </>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link href={listHref(status, page - 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus récentes
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link href={listHref(status, page + 1)} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus anciennes
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function OfferRow({ offer }: { offer: Offer }) {
  const urgent = offer.urgency === "URGENT" && offer.status === "PENDING";
  return (
    <li>
      <Link
        href={`/technicien/propositions/${encodeURIComponent(offer.id)}`}
        className="flex items-center gap-3 rounded-md py-4 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-2"
      >
        <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="font-medium">{equipmentName(offer.equipment)}</p>
            <p className="text-sm text-muted-foreground">
              {offer.place.city}
              {offer.distance_km !== null ? ` · ${Math.round(offer.distance_km)} km` : ""}
            </p>
          </div>
          <div className="flex flex-col gap-1 sm:items-end sm:text-right">
            <p className={cn("text-sm font-medium", urgent && "text-primary")}>
              {urgencyText(offer.urgency, offer.scheduled_for)} · {formatCents(offer.travel_fee_cents, offer.currency)}
            </p>
            {offer.price_increased ? (
              <p className="flex items-center gap-1 text-sm text-muted-foreground">
                <TrendingUp aria-hidden="true" className="size-4" />
                Frais de déplacement augmentés
              </p>
            ) : null}
            {offer.status !== "PENDING" ? (
              <p className="text-sm text-muted-foreground">{OFFER_STATUS_LABEL[offer.status]}</p>
            ) : (
              <p className="text-sm text-muted-foreground">Reçue le {dateTimeFormat.format(new Date(offer.offered_at))}</p>
            )}
          </div>
        </div>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
    </li>
  );
}
