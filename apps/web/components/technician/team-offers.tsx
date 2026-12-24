"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { ChoiceCard, choiceListClass } from "@/components/ui/choice-card";
import { Confirm } from "@/components/ui/confirm";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { Panel } from "@/components/ui/panel";
import { RowMeta, RowTitle } from "@/components/ui/row-list";
import { Urgent } from "@/components/ui/status";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { formatCents } from "@/lib/quote";
import { equipmentName, urgencyText, type EquipmentSnapshot } from "@/lib/technician/offers";
import type { TeamOffer } from "@/lib/technician/team";
import { assignOffer } from "@/lib/technician/team-actions";
import { TeamUnavailable } from "@/components/technician/team-unavailable";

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
  const name = equipmentName(offer.equipment as EquipmentSnapshot);
  const place = [offer.place.postal_code, offer.place.city].filter(Boolean).join(" ");
  const person = recipients.find((recipient) => recipient.offer_id === chosen);

  return (
    <li className="flex flex-col gap-4 py-5">
      <div className="flex items-start gap-3">
        <EquipmentIcon name={name} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <RowTitle>{name}</RowTitle>
          <RowMeta>{[urgencyText(offer.urgency, offer.scheduled_for), place].filter(Boolean).join(" · ")}</RowMeta>
        </div>
        {offer.urgency === "URGENT" ? <Urgent /> : null}
      </div>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Qui intervient ?</legend>
        <div className={choiceListClass}>
          {recipients.map((recipient) => (
            <ChoiceCard
              key={recipient.offer_id}
              name={`technicien-${offer.service_request_id}`}
              value={recipient.offer_id}
              checked={chosen === recipient.offer_id}
              disabled={pending || !recipient.online}
              onChange={(value) => {
                setMessage(null);
                setChosen(value);
              }}
            >
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-medium">
                  {recipient.first_name} {recipient.last_name.slice(0, 1)}.
                </span>
                <span className="text-sm text-muted-foreground">
                  {recipient.online
                    ? [recipient.distance_km !== null ? `${recipient.distance_km}\u00a0km` : null, formatCents(recipient.technician_fee_cents)]
                        .filter(Boolean)
                        .join(" · ")
                    : "hors ligne"}
                </span>
              </span>
            </ChoiceCard>
          ))}
        </div>
      </fieldset>
      {person ? (
        <Confirm
          title={`Confier cette demande à ${person.first_name} ${person.last_name} ?`}
          actions={
            <>
              <Button
                size="touch"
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
              <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setChosen(null)}>
                Annuler
              </Button>
            </>
          }
        >
          Le client est prévenu et {person.first_name} reçoit l&apos;adresse.
        </Confirm>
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
      description="Chaque technicien peut accepter la sienne ; vous pouvez aussi choisir qui intervient, parmi ceux qui sont en ligne."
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
