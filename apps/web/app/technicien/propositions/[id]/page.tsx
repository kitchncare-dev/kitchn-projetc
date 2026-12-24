import type { Metadata } from "next";
import { establishmentKindLabel } from "@/lib/customer/establishment-kinds";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { EquipmentFacts } from "@/components/technician/equipment-facts";
import { buttonVariants } from "@/components/ui/button-variants";
import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { BackLink, Fronton, FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { Status, Urgent } from "@/components/ui/status";
import { getOnlineStatus, getTechnicianContext } from "@/lib/technician/context";
import {
  OFFER_STATUS_LABEL,
  dateTimeFormat,
  equipmentName,
  formatCents,
  urgencyText,
} from "@/lib/technician/offers";
import { fetchOffer } from "@/lib/technician/offers-server";
import { formatKm } from "@/lib/text-format";

import { OfferResponse } from "./offer-response";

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
  const name = equipmentName(offer.equipment);
  const answerable = offer.allowed_actions.includes("accept") || offer.allowed_actions.includes("decline");

  return (
    <>
      <Fronton
        back={<BackLink href="/technicien/propositions">Propositions</BackLink>}
        title={name}
        lead={<EquipmentDrawing name={name} className="mt-0.5 size-14 text-muted-foreground sm:size-16" />}
        meta={
          <p>
            {offer.place.city}
            {offer.distance_km !== null ? ` · à ${formatKm(offer.distance_km)}` : ""}
          </p>
        }
        status={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <Status tone={pending ? "todo" : offer.status === "ACCEPTED" ? "done" : "off"} className="text-base">
              {OFFER_STATUS_LABEL[offer.status]}
              {offer.responded_at && !pending ? ` le ${dateTimeFormat.format(new Date(offer.responded_at))}` : ""}
            </Status>
            {offer.urgency === "URGENT" && pending ? <Urgent /> : null}
          </span>
        }
        action={
          <div className="flex flex-col gap-3">
            <p className="flex items-baseline justify-between gap-x-4 md:flex-col md:items-end">
              <span className="order-2 font-heading text-2xl font-bold md:order-1">
                {formatCents(offer.technician_fee_cents ?? offer.travel_fee_cents, offer.currency)}
              </span>
              <span className="order-1 text-sm text-muted-foreground md:order-2">Vous percevez pour le déplacement</span>
            </p>
            {offer.assignment_id ? (
              <Link
                href={`/technicien/affectations/${encodeURIComponent(offer.assignment_id)}`}
                className={buttonVariants({ size: "touch" })}
              >
                Voir la fiche de mission
              </Link>
            ) : null}
          </div>
        }
      />
      {/* Un seul conteneur : la réponse reste collée en bas du téléphone pendant toute la lecture, et passe à droite sur ordinateur. */}
      <PageBody className={answerable ? "lg:grid lg:grid-cols-[minmax(0,1fr)_21rem] lg:content-start lg:items-start lg:gap-14" : undefined}>
        <div className="flex min-w-0 flex-col gap-10">
          {offer.price_increased && pending ? (
            <Notice tone="info">
              Le client a accepté d&apos;augmenter les frais de déplacement pour trouver un technicien.
            </Notice>
          ) : null}
          <Panel id="problem-title" title="Panne décrite par le client">
            <p className="max-w-prose whitespace-pre-line">{offer.description}</p>
          </Panel>
          <Panel id="place-title" title="Où et quand">
            <Plate
              items={[
                { label: "Délai", value: urgencyText(offer.urgency, offer.scheduled_for), wide: offer.urgency === "SCHEDULED" },
                { label: "Lieu", value: `${offer.place.city} (${offer.place.postal_code})` },
                { label: "Type de lieu", value: establishmentKindLabel(offer.place.kind) },
                { label: "Reçue le", value: dateTimeFormat.format(new Date(offer.offered_at)) },
              ]}
            />
            {pending ? (
              <p className="text-sm text-muted-foreground">
                L&apos;adresse exacte et le contact sur place s&apos;affichent une fois la demande acceptée.
              </p>
            ) : null}
          </Panel>
          <Panel id="equipment-title" title="Équipement">
            <EquipmentFacts equipment={offer.equipment} />
          </Panel>
        </div>
        <OfferResponse
          offerId={offer.id}
          canAccept={offer.allowed_actions.includes("accept")}
          canDecline={offer.allowed_actions.includes("decline")}
          initialOnline={online}
        />
      </PageBody>
    </>
  );
}

export default function OfferPage({ params }: PageProps<"/technicien/propositions/[id]">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton />
            <PageBody>
              <RowsSkeleton rows={3} />
            </PageBody>
          </>
        }
      >
        <OfferDetail params={params} />
      </Suspense>
    </main>
  );
}
