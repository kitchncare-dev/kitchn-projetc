"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { formatCents } from "@/lib/quote";
import { equipmentName, urgencyText, type EquipmentSnapshot } from "@/lib/technician/offers";
import type { TeamOffer } from "@/lib/technician/team";
import { assignOffer } from "@/lib/technician/team-actions";
import { TeamUnavailable } from "@/components/technician/team-unavailable";

// Technicien choisi : en encre. Base « ghost », dont le survol
// se remplace proprement (celui de « secondary » est une valeur arbitraire que la fusion des classes garde).
export const CHOSEN = "bg-foreground text-background hover:bg-foreground/90 hover:text-background";

// Demandes proposées à l'équipe (R14), vues par son responsable : une ligne par demande, avec les techniciens qui
// l'ont reçue. « Attribuer » accepte la proposition du technicien choisi : le client est prévenu, c'est donc
// confirmé en ligne (ADR 0013), avec la même clé d'idempotence à chaque essai.

function TeamOfferRow({ item }: { item: TeamOffer }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [chosen, setChosen] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const keys = useRef(new Map<string, string>());
  const { offer, recipients } = item;
  const place = [offer.place.postal_code, offer.place.city].filter(Boolean).join(" ");
  const person = recipients.find((recipient) => recipient.offer_id === chosen);

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <EquipmentIcon name={equipmentName(offer.equipment as EquipmentSnapshot)} />
          <div className="min-w-0">
            <p className="font-medium">{equipmentName(offer.equipment as EquipmentSnapshot)}</p>
            <p className="text-sm text-muted-foreground">
              {[urgencyText(offer.urgency, offer.scheduled_for), place].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        {offer.urgency === "URGENT" ? <StatusPill tone="action">Urgent</StatusPill> : null}
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm text-muted-foreground">Qui intervient ?</legend>
        <div className="flex flex-wrap gap-3">
          {recipients.map((recipient) => (
            <Button
              key={recipient.offer_id}
              variant={chosen === recipient.offer_id ? "ghost" : "secondary"}
              className={chosen === recipient.offer_id ? CHOSEN : undefined}
              aria-pressed={chosen === recipient.offer_id}
              isDisabled={pending || !recipient.online}
              onPress={() => {
                setMessage(null);
                setChosen(recipient.offer_id);
              }}
            >
              {recipient.first_name} {recipient.last_name.slice(0, 1)}.
              <span className="font-normal tabular-nums">
                {recipient.online
                  ? [
                      recipient.distance_km !== null ? ` · ${recipient.distance_km} km` : "",
                      ` · ${formatCents(recipient.technician_fee_cents)}`,
                    ].join("")
                  : " · hors ligne"}
              </span>
            </Button>
          ))}
        </div>
      </fieldset>
      {person ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <p>
            Confier cette demande à {person.first_name} {person.last_name} ? Le client est prévenu et {person.first_name} reçoit
            l&apos;adresse.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              isDisabled={offline || pending}
              isPending={pending}
              onPress={() =>
                startTransition(async () => {
                  const key = keys.current.get(person.offer_id) ?? crypto.randomUUID();
                  keys.current.set(person.offer_id, key);
                  const result = await assignOffer(person.offer_id, key);
                  if (!result.ok) {
                    setMessage(result.message);
                    if (result.kind === "conflict") router.refresh();
                    return;
                  }
                  toast({ title: `Demande confiée à ${person.first_name}` });
                  router.refresh();
                })
              }
            >
              Confier à {person.first_name}
            </Button>
            <Button variant="ghost" isDisabled={pending} onPress={() => setChosen(null)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : null}
      <ActionNotes offline={offline} what="attribuer une demande" message={message} />
    </li>
  );
}

export function TeamOffers({ items }: { items: TeamOffer[] | null }) {
  return (
    <Panel
      id="team-offers-title"
      title="Demandes pour votre équipe"
      description="Chaque technicien peut accepter la sienne ; vous pouvez aussi choisir qui intervient. Seuls les techniciens en ligne peuvent être choisis."
      tone={items && items.length > 0 ? "highlight" : "default"}
    >
      {items === null ? (
        <TeamUnavailable what="Les demandes de l'équipe" />
      ) : items.length === 0 ? (
        <p className="text-muted-foreground">
          Aucune demande en attente pour l&apos;équipe. Elles apparaissent ici dès qu&apos;un de vos techniciens en reçoit une.
        </p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((item) => (
            <TeamOfferRow key={item.offer.service_request_id} item={item} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
