"use client";

import { useRef, useState } from "react";

import { SlotsEditor, emptySlot, slotsOut, type Slot } from "@/components/quote/slots-editor";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import {
  acceptQuote,
  chooseQuoteSlot,
  proposeQuoteSlot,
  refuseQuote,
  scheduleQuote,
} from "@/lib/customer/request-actions";
import { formatCents, type Quote } from "@/lib/quote";

import { slotText } from "./slot-text";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Choix du restaurateur sur le devis (R03, F15) : réparer maintenant, planifier, choisir ou proposer un créneau, refuser. Un
// devis expiré clôt la demande pour de bon (R22) : plus de réouverture. Confirmé en ligne (ADR 0013) : chaque choix engage un prix et prévient le technicien. Les boutons
// affichés sont ceux de `allowed_actions` ; les montants viennent de l'API.

type Step = "accept" | "schedule" | "propose" | "refuse" | null;

export function QuoteDecision({ quote }: { quote: Quote }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [step, setStep] = useState<Step>(null);
  const [reason, setReason] = useState("");
  const acceptKey = useRef<string | null>(null);
  const can = (action: string) => quote.allowed_actions.includes(action);
  const { version } = quote;
  const money = (cents: number) => formatCents(cents, version.currency);
  const done = () => setStep(null);

  if (quote.allowed_actions.length === 0) return null;

  const notes = (
    <>
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour répondre au devis.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
    </>
  );
  const back = (
    <Button variant="outline" size="touch" isDisabled={pending} onPress={done}>
      Retour
    </Button>
  );

  if (step === "accept")
    return (
      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <p className="font-medium">Réparer maintenant pour {money(version.total_with_travel_fee_cents)} TTC ?</p>
        <p className="text-sm text-muted-foreground">Déplacement compris.</p>
        {notes}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            size="touch"
            isDisabled={busy}
            onPress={() => {
              acceptKey.current ??= crypto.randomUUID();
              const key = acceptKey.current;
              run(() => acceptQuote(quote.id, key), "Devis accepté", done);
            }}
           isPending={pending}>
            {pending ? "Envoi…" : "Confirmer"}
          </Button>
          {back}
        </div>
      </div>
    );

  if (step === "schedule")
    return (
      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <p className="font-medium">Planifier la réparation ?</p>
        <p className="text-sm text-muted-foreground">Déplacement de ce jour facturé à part : {money(version.travel_fee_cents)}.</p>
        {version.slots.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Vous pourrez ensuite proposer un créneau, ou choisir parmi ceux du technicien.
          </p>
        ) : null}
        {notes}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="touch" isDisabled={busy} onPress={() => run(() => scheduleQuote(quote.id), "Réparation à planifier", done)} isPending={pending}>
            {pending ? "Envoi…" : "Confirmer"}
          </Button>
          {back}
        </div>
      </div>
    );

  if (step === "propose") return <ProposeSlot quoteId={quote.id} onDone={done} />;

  if (step === "refuse")
    return (
      <div className="flex flex-col gap-3 border-t border-border pt-4">
        <p className="font-medium">Refuser le devis ?</p>
        <p className="text-sm text-muted-foreground">Déplacement dû : {money(version.travel_fee_cents)}.</p>
        <TextField label="Motif" optional multiline value={reason} onChange={setReason} maxLength={1000} inputClassName="min-h-20" />
        {notes}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="destructive" size="touch" isDisabled={busy} onPress={() => run(() => refuseQuote(quote.id, reason), "Devis refusé", done)} isPending={pending}>
            {pending ? "Envoi…" : "Refuser"}
          </Button>
          {back}
        </div>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {can("choose_slot") && version.slots.length > 0 ? (
        <ul className="divide-y divide-border border-y border-border" aria-label="Créneaux proposés">
          {version.slots.map((slot) => (
            <li key={slot.id} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 text-sm">{slotText(slot)}</span>
              <Button
                variant="outline"
                size="touch"
                className="shrink-0"
                isDisabled={busy}
                onPress={() => run(() => chooseQuoteSlot(quote.id, slot.id), "Créneau choisi")}
              >
                Choisir
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {notes}
      <div className="flex flex-col gap-2 sm:flex-row">
        {can("accept") ? (
          <Button size="touch" isDisabled={busy} onPress={() => setStep("accept")}>
            Réparer maintenant
          </Button>
        ) : null}
        {can("schedule") ? (
          <Button variant={can("accept") ? "outline" : "default"} size="touch" isDisabled={busy} onPress={() => setStep("schedule")}>
            Planifier
          </Button>
        ) : null}
        {can("propose_slot") ? (
          <Button
            variant={version.slots.length > 0 || quote.customer_slot ? "outline" : "default"}
            size="touch"
            isDisabled={busy}
            onPress={() => setStep("propose")}
          >
            {quote.customer_slot ? "Changer mon créneau" : version.slots.length > 0 ? "Proposer un autre créneau" : "Proposer un créneau"}
          </Button>
        ) : null}
      </div>
      {can("refuse") ? (
        <Button variant="ghost" size="touch" className="-ml-4 self-start px-4 text-destructive" isDisabled={busy} onPress={() => setStep("refuse")}>
          {quote.status === "TO_SCHEDULE" ? "Refuser le devis" : "Refuser"}
        </Button>
      ) : null}
    </div>
  );
}

/** Créneau du client : un seul à la fois, le technicien l'accepte ou en propose d'autres. */
function ProposeSlot({ quoteId, onDone }: { quoteId: string; onDone: () => void }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [slots, setSlots] = useState<Slot[]>(() => [emptySlot()]);
  const [errors, setErrors] = useState<Record<string, string>>({});

  function submit() {
    const found: Record<string, string> = {};
    const [slot] = slotsOut(slots, found);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    run(() => proposeQuoteSlot(quoteId, slot), "Créneau proposé au technicien", onDone);
  }

  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <p className="font-medium">Quand le technicien peut-il venir ?</p>
      <SlotsEditor
        slots={slots}
        setSlots={setSlots}
        errors={errors}
        max={1}
        hint="Heure de Paris, 12 h au plus, dans les 90 jours. Le prix du devis ne change pas."
      />
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour envoyer le créneau.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button size="touch" isDisabled={busy} onPress={submit} isPending={pending}>
          {pending ? "Envoi…" : "Envoyer au technicien"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={onDone}>
          Retour
        </Button>
      </div>
    </div>
  );
}
