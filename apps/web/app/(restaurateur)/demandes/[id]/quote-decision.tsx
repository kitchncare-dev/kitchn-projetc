"use client";

import { useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import {
  acceptQuote,
  chooseQuoteSlot,
  refuseQuote,
  reopenQuote,
  scheduleQuote,
} from "@/lib/customer/request-actions";
import { formatCents, type Quote } from "@/lib/quote";

import { slotText } from "./slot-text";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Choix du restaurateur sur le devis (R03, F15) : réparer maintenant, planifier, choisir un créneau, refuser,
// rouvrir. Confirmé en ligne (ADR 0013) : chaque choix engage un prix et prévient le technicien. Les boutons
// affichés sont ceux de `allowed_actions` ; les montants viennent de l'API.

type Step = "accept" | "schedule" | "refuse" | null;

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
            Le technicien vous proposera ensuite ses créneaux ; vous serez prévenu pour en choisir un.
          </p>
        ) : null}
        {notes}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button size="touch" isDisabled={busy} onPress={() => run(() => scheduleQuote(quote.id), "Créneau à choisir", done)} isPending={pending}>
            {pending ? "Envoi…" : "Confirmer"}
          </Button>
          {back}
        </div>
      </div>
    );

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
      {quote.status === "TO_SCHEDULE" && version.slots.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          En attente des créneaux du technicien : vous serez prévenu dès qu&apos;il les propose.
        </p>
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
        {can("reopen") ? (
          <Button size="touch" isDisabled={busy} onPress={() => run(() => reopenQuote(quote.id), "Devis rouvert")} isPending={pending}>
            {pending ? "Envoi…" : "Rouvrir le devis"}
          </Button>
        ) : null}
      </div>
      {can("refuse") ? (
        <Button variant="ghost" size="touch" className="-ml-5 self-start text-destructive" isDisabled={busy} onPress={() => setStep("refuse")}>
          Refuser
        </Button>
      ) : null}
    </div>
  );
}
