"use client";

import { establishmentKindLabel } from "@/lib/customer/establishment-kinds";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, TrendingUp } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { RowLink, RowList, RowMeta, RowMetaItems, RowTitle } from "@/components/ui/row-list";
import { Status, Urgent } from "@/components/ui/status";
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
import { formatKm } from "@/lib/text-format";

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
        <EmptyState
          title={empty.title}
          action={
            status === "PENDING" ? (
              <Link href="/technicien/profil" className={buttonVariants({ variant: "outline", size: "touch" })}>
                Vérifier mon profil
              </Link>
            ) : (
              <Link href="/technicien/propositions" className={buttonVariants({ variant: "outline", size: "touch" })}>
                Voir les propositions en attente
              </Link>
            )
          }
        >
          {empty.text}
        </EmptyState>
      ) : (
        <>
          <p className={pages > 1 ? "text-sm text-muted-foreground" : "sr-only"} aria-live="polite">
            {total} proposition{total > 1 ? "s" : ""}
            {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
          </p>
          {status === "PENDING" ? (
            <ul className="flex flex-col gap-4">
              {items.map((offer) => (
                <OfferCard key={offer.id} offer={offer} />
              ))}
            </ul>
          ) : (
            <RowList>
              {items.map((offer) => (
                <OfferRow key={offer.id} offer={offer} />
              ))}
            </RowList>
          )}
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

const offerHref = (offer: Offer) =>
  // Proposition acceptée : la ligne mène à la fiche de mission (en cours ou terminée)
  offer.assignment_id
    ? `/technicien/affectations/${encodeURIComponent(offer.assignment_id)}`
    : `/technicien/propositions/${encodeURIComponent(offer.id)}`;

const offerPlace = (offer: Offer) => [
  establishmentKindLabel(offer.place.kind),
  offer.place.city,
  offer.distance_km !== null ? formatKm(offer.distance_km) : null,
];

const offerFee = (offer: Offer) => formatCents(offer.technician_fee_cents ?? offer.travel_fee_cents, offer.currency);

/** Proposition à laquelle répondre : un bon. En tête, le délai et l'heure ; dessous, l'appareil, le lieu, le montant. */
function OfferCard({ offer }: { offer: Offer }) {
  const name = equipmentName(offer.equipment);
  return (
    <li>
      <Link
        href={offerHref(offer)}
        className="group flex flex-col overflow-hidden rounded-xl border-[1.5px] border-foreground transition-colors duration-100 hover:bg-muted active:bg-accent"
      >
        <span className="flex items-center justify-between gap-3 border-b border-border bg-muted px-4 py-2 text-sm">
          {offer.urgency === "URGENT" ? (
            <Urgent />
          ) : (
            <span className="flex items-center gap-2 font-semibold">
              {offer.urgency === "SCHEDULED" ? <CalendarDays aria-hidden="true" className="size-4" /> : null}
              {urgencyText(offer.urgency, offer.scheduled_for)}
            </span>
          )}
          <time dateTime={offer.offered_at} className="shrink-0 text-muted-foreground">
            <span className="sr-only">Reçue le </span>
            {dateTimeFormat.format(new Date(offer.offered_at))}
          </time>
        </span>
        <span className="flex items-center gap-3 p-4">
          <EquipmentIcon name={name} />
          <span className="flex min-w-0 flex-1 flex-col gap-1">
            <RowTitle className="text-lg">{name}</RowTitle>
            <RowMetaItems items={offerPlace(offer)} />
            {offer.price_increased ? (
              <RowMeta className="flex items-center gap-2 text-foreground">
                <TrendingUp aria-hidden="true" className="size-4 shrink-0" />
                Frais de déplacement augmentés
              </RowMeta>
            ) : null}
          </span>
          <span className="shrink-0 self-start text-right">
            <span className="block font-heading text-2xl leading-none font-bold">{offerFee(offer)}</span>
            <span className="mt-1 block text-sm text-muted-foreground">déplacement</span>
          </span>
        </span>
      </Link>
    </li>
  );
}

function OfferRow({ offer }: { offer: Offer }) {
  const name = equipmentName(offer.equipment);
  return (
    <li>
      <RowLink href={offerHref(offer)} lead={<EquipmentIcon name={name} />} trail={<span className="font-semibold">{offerFee(offer)}</span>}>
        <RowTitle>{name}</RowTitle>
        <Status tone={offer.status === "ACCEPTED" ? "done" : "off"}>{OFFER_STATUS_LABEL[offer.status]}</Status>
        <RowMetaItems items={offerPlace(offer)} />
      </RowLink>
    </li>
  );
}
