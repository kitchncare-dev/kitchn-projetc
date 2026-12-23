"use client";

import { useState, useTransition } from "react";
import { MapPin, Navigation, Phone } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { PlaceMap } from "@/components/maps/place-map";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { directionsHref } from "@/lib/maps/directions";
import { useIsOffline } from "@/lib/offline/connection";
import { revealSparePartContact } from "@/lib/spare-parts/actions";
import type { SparePart, SparePartContact } from "@/lib/spare-parts/types";

// Lieu de retrait d'une pièce (fiche technicien, F31). L'adresse exacte et le téléphone ne sont lus qu'à la demande
// (« Voir le lieu ») ; ensuite : carte du lieu, « Y aller » (application de navigation de l'appareil) et « Appeler ».

const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

export function PartLocation({ part }: { part: SparePart }) {
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [contact, setContact] = useState<SparePartContact | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  // Lien d'itinéraire calculé au clic, dans le navigateur (il dépend de l'appareil)
  const [directions, setDirections] = useState<string | null>(null);

  const address = contact ? `${contact.address_line1}, ${contact.postal_code} ${contact.city}` : null;

  return (
    <section aria-labelledby="place-title" className="flex flex-col gap-4">
      <h2 id="place-title" className="text-xl font-semibold">
        Lieu de retrait
      </h2>
      {!contact ? (
        <>
          <p className="flex items-start gap-2 text-muted-foreground tabular-nums">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span>
              {part.place.city} ({part.place.department_code})
              {part.distance_km !== null ? `, à ${km.format(part.distance_km)} km de votre zone` : ""} · chez{" "}
              {part.seller_name}
            </span>
          </p>
          <Button
            size="touch"
            className="self-stretch sm:self-start"
            isDisabled={offline || pending}
            isPending={pending}
            onPress={() =>
              startTransition(async () => {
                setMessage(null);
                const result = await revealSparePartContact(part.id);
                if (!result.ok) return setMessage(result.message);
                const { latitude, longitude } = result.contact;
                setContact(result.contact);
                if (latitude != null && longitude != null)
                  setDirections(directionsHref({ latitude, longitude }, part.name));
              })
            }
          >
            <MapPin aria-hidden="true" data-icon="inline-start" />
            Voir le lieu et le contact
          </Button>
          <ActionNotes offline={offline} what="voir le lieu" message={message} />
        </>
      ) : (
        <div role="status" className="flex flex-col gap-4">
          <dl className="grid gap-1 sm:grid-cols-[auto_1fr] sm:gap-x-6">
            <dt className="text-sm text-muted-foreground">Adresse</dt>
            <dd className="font-medium">{address}</dd>
            <dt className="text-sm text-muted-foreground">Contact</dt>
            <dd>
              {contact.contact_name} · {contact.seller_name}
            </dd>
          </dl>
          {contact.latitude != null && contact.longitude != null ? (
            <PlaceMap latitude={contact.latitude} longitude={contact.longitude} label={`Lieu de retrait, ${address}`} />
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row">
            {directions ? (
              <a href={directions} className={buttonVariants({ size: "touch" })}>
                <Navigation aria-hidden="true" data-icon="inline-start" />Y aller
              </a>
            ) : (
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address ?? "")}`}
                target="_blank"
                rel="noopener noreferrer"
                className={buttonVariants({ size: "touch" })}
              >
                <Navigation aria-hidden="true" data-icon="inline-start" />Y aller
              </a>
            )}
            <a
              href={`tel:${contact.contact_phone.replace(/[^\d+]/g, "")}`}
              className={buttonVariants({ variant: "outline", size: "touch", className: "tabular-nums" })}
            >
              <Phone aria-hidden="true" data-icon="inline-start" />
              Appeler le {contact.contact_phone}
            </a>
          </div>
          <p className="text-sm text-muted-foreground">
            Appelez avant de vous déplacer : la pièce n&apos;est ni réservée ni payée sur la plateforme.
          </p>
        </div>
      )}
    </section>
  );
}
