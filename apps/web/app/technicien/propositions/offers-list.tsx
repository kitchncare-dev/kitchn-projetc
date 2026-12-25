"use client";

import { establishmentKindLabel } from "@/lib/customer/establishment-kinds";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { TrendingUp } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { CardLink, CardList, CardMeta, CardTitle, cardClass } from "@/components/ui/card-list";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import { bffGet } from "@/lib/offline/bff";
import { useLiveInterval } from "@/lib/offline/live";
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
  const every = useLiveInterval();
  const query = useQuery({
    queryKey: offersKey(ownerId, status, page),
    queryFn: ({ signal }) => bffGet<OffersPage>(offersBffPath(status, page), signal),
    initialData: initial,
    initialDataUpdatedAt: initial.fetchedAt,
    refetchInterval: status === "PENDING" && !offline ? every(30_000) : false,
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
        <div className={cn(cardClass, "py-8 sm:p-8")}>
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
          <CardList>
            {items.map((offer) => (
              <OfferRow key={offer.id} offer={offer} />
            ))}
          </CardList>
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

/** Couleur de l'urgence (choix du propriétaire, dans la palette) : urgente en rouge, planifiée en cuivre, normale à l'encre. */
const URGENCY_TONE: Record<Offer["urgency"], StatusTone> = { URGENT: "danger", SCHEDULED: "action", NORMAL: "ink" };

function OfferRow({ offer }: { offer: Offer }) {
  return (
    <li>
      {/* Proposition acceptée : la carte mène à la fiche de mission (en cours ou terminée) */}
      <CardLink
        href={
          offer.assignment_id
            ? `/technicien/affectations/${encodeURIComponent(offer.assignment_id)}`
            : `/technicien/propositions/${encodeURIComponent(offer.id)}`
        }
        lead={<EquipmentIcon name={equipmentName(offer.equipment)} />}
      >
        <StatusPill tone={URGENCY_TONE[offer.urgency]}>{urgencyText(offer.urgency, offer.scheduled_for)}</StatusPill>
        <div className="flex flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <CardTitle>{equipmentName(offer.equipment)}</CardTitle>
            <span className="shrink-0 font-heading text-lg font-semibold tabular-nums">
              {formatCents(offer.technician_fee_cents ?? offer.travel_fee_cents, offer.currency)}
            </span>
          </div>
          <CardMeta>
            {establishmentKindLabel(offer.place.kind) ? `${establishmentKindLabel(offer.place.kind)} · ` : ""}
            {offer.place.city}
            {offer.distance_km !== null ? ` · ${Math.round(offer.distance_km)} km` : ""}
          </CardMeta>
        </div>
        {offer.price_increased ? (
          <CardMeta className="flex items-center gap-2">
            <TrendingUp aria-hidden="true" className="size-4 shrink-0" />
            Frais de déplacement augmentés
          </CardMeta>
        ) : null}
        <CardMeta className="tabular-nums">
          {offer.status !== "PENDING"
            ? OFFER_STATUS_LABEL[offer.status]
            : `Reçue le ${dateTimeFormat.format(new Date(offer.offered_at))}`}
        </CardMeta>
      </CardLink>
    </li>
  );
}
