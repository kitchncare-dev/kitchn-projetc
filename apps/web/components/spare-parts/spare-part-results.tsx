"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { Phone } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { StatusPill } from "@/components/ui/status-pill";
import { useIsOffline } from "@/lib/offline/connection";
import { revealSparePartContact } from "@/lib/spare-parts/actions";
import { CONDITION_LABEL, type SparePart, type SparePartContact } from "@/lib/spare-parts/types";

// Résultats d'une recherche de pièces (F31) : en lignes à filets. Les coordonnées ne sont lues qu'à la demande
// (« Voir les coordonnées »), en ligne : on appelle le contact pour obtenir la pièce.

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
const km = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

function Contact({ contact }: { contact: SparePartContact }) {
  const tel = contact.contact_phone.replace(/[^\d+]/g, "");
  return (
    <div role="status" className="flex flex-col gap-3 rounded-xl bg-muted p-4">
      <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr] sm:gap-x-6">
        <dt className="text-muted-foreground">Contact</dt>
        <dd className="font-medium">
          {contact.contact_name} · {contact.seller_name}
        </dd>
        <dt className="text-muted-foreground">Retrait</dt>
        <dd>
          {contact.address_line1}, {contact.postal_code} {contact.city}
        </dd>
      </dl>
      <a href={`tel:${tel}`} className={buttonVariants({ variant: "outline", className: "self-start tabular-nums" })}>
        <Phone aria-hidden="true" data-icon="inline-start" />
        Appeler le {contact.contact_phone}
      </a>
    </div>
  );
}

function PartRow({ part }: { part: SparePart }) {
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [contact, setContact] = useState<SparePartContact | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const details = [part.brand, part.reference ? `Réf. ${part.reference}` : null, part.equipment_type?.name]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex gap-4">
        {part.has_photo ? (
          <Image
            src={`/bff/pieces/${part.id}/photo`}
            alt={`Photo : ${part.name}`}
            width={80}
            height={80}
            unoptimized
            className="size-20 shrink-0 rounded-xl bg-muted object-cover"
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <p className="font-medium">{part.name}</p>
            {part.price_cents !== null ? (
              <p className="font-medium tabular-nums">{euros.format(part.price_cents / 100)}</p>
            ) : null}
          </div>
          {details ? <p className="text-sm text-muted-foreground">{details}</p> : null}
          <p className="text-sm text-muted-foreground tabular-nums">
            {part.place.city} ({part.place.department_code})
            {part.distance_km !== null ? ` · à ${km.format(part.distance_km)} km` : ""} · {part.seller_name}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            <StatusPill>{CONDITION_LABEL[part.condition]}</StatusPill>
            <StatusPill>
              {part.quantity} en stock
            </StatusPill>
          </div>
          {part.description ? <p className="mt-1 max-w-prose text-sm">{part.description}</p> : null}
        </div>
      </div>
      {contact ? (
        <Contact contact={contact} />
      ) : (
        <Button
          variant="outline"
          className="self-start"
          isDisabled={offline || pending}
          isPending={pending}
          onPress={() =>
            startTransition(async () => {
              setMessage(null);
              const result = await revealSparePartContact(part.id);
              if (result.ok) setContact(result.contact);
              else setMessage(result.message);
            })
          }
        >
          Voir les coordonnées
        </Button>
      )}
      <ActionNotes offline={offline} what="voir les coordonnées" message={message} />
    </li>
  );
}

export function SparePartResults({ items }: { items: SparePart[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {items.map((part) => (
        <PartRow key={part.id} part={part} />
      ))}
    </ul>
  );
}
