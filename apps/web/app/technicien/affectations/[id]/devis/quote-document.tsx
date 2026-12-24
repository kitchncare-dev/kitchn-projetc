"use client";

import { useState } from "react";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { LINE_KIND_LABEL, formatCents, type Quote } from "@/lib/technician/offers";

// Document du devis accepté (F15) : à imprimer ou enregistrer en PDF depuis le navigateur (aucune bibliothèque).
// « Déplacement inclus » fusionne les frais de déplacement dans le total à payer ; tous les montants viennent de
// l'API (total_with_travel_fee_cents), le navigateur n'en calcule aucun.

export type QuoteParty = {
  company: string;
  technician: string;
};

export type QuoteClient = {
  name: string | null;
  address_line1: string | null;
  address_line2: string | null;
  postal_code: string;
  city: string;
};

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

const percent = (bp: number) => `${(bp / 100).toLocaleString("fr-FR")} %`;

export function QuoteDocument({
  quote,
  from,
  client,
  equipment,
}: {
  quote: Quote;
  from: QuoteParty;
  client: QuoteClient;
  equipment: string;
}) {
  const [withTravel, setWithTravel] = useState(true);
  const { version } = quote;
  const money = (cents: number) => formatCents(cents, version.currency);
  const decided = quote.decided_at ? dayFormat.format(new Date(quote.decided_at)) : null;

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {/* Seul le document s'imprime : ni l'en-tête de l'application, ni les commandes */}
      <style>{`@media print {
        body * { visibility: hidden; }
        #devis-document, #devis-document * { visibility: visible; }
        #devis-document { position: absolute; inset: 0; padding: 0; border: 0; }
      }`}</style>

      <div className="flex flex-col gap-3 sm:flex-row-reverse sm:items-center sm:justify-end sm:gap-6">
        <Checkbox className="sm:pt-2.5" isSelected={withTravel} onChange={setWithTravel}>
          Inclure le déplacement dans le total
        </Checkbox>
        <Button size="touch" className="w-full sm:w-auto" onPress={() => window.print()}>
          <Download aria-hidden="true" />
          Télécharger en PDF
        </Button>
      </div>
      <p className="-mt-3 text-sm text-muted-foreground">
        Dans la fenêtre d&apos;impression, choisissez « Enregistrer au format PDF ».
      </p>

      <article id="devis-document" className="flex flex-col gap-6 rounded-xl border-[1.5px] border-foreground bg-card p-4 text-sm sm:p-8 sm:text-base">
        <header className="flex flex-col gap-4 border-b-[1.5px] border-foreground pb-5 sm:flex-row sm:justify-between">
          <div>
            <p className="font-heading text-xl font-bold">{from.company}</p>
            <p className="text-muted-foreground">{from.technician}</p>
          </div>
          <div className="sm:text-right">
            <h2 className="font-heading text-2xl font-bold">Devis</h2>
            <p className="text-muted-foreground tabular-nums">
              N° {quote.id.slice(0, 8).toUpperCase()}-V{version.number}
            </p>
            {decided ? <p className="text-muted-foreground">Accepté le {decided}</p> : null}
          </div>
        </header>

        <section aria-label="Client" className="flex flex-col gap-1">
          <p className="text-sm text-muted-foreground">Client</p>
          <address className="not-italic">
            {client.name ? <span className="block font-semibold">{client.name}</span> : null}
            {client.address_line1 ? <span className="block">{client.address_line1}</span> : null}
            {client.address_line2 ? <span className="block">{client.address_line2}</span> : null}
            <span className="block">
              {client.postal_code} {client.city}
            </span>
          </address>
          <p className="mt-3 text-sm text-muted-foreground">Équipement</p>
          <p className="font-semibold">{equipment}</p>
        </section>

        {/* Mobile : une ligne par prestation ; un tableau à cinq colonnes y défilerait. L'impression garde le tableau. */}
        <ul className="divide-y divide-border border-y border-border sm:hidden print:hidden">
          {version.lines.map((line) => (
            <li key={line.position} className="flex flex-col gap-0.5 py-3">
              <span className="flex justify-between gap-4 text-base font-medium">
                <span className="min-w-0">{line.label}</span>
                <span className="shrink-0">{money(line.total_cents)}</span>
              </span>
              <span className="text-muted-foreground">
                {LINE_KIND_LABEL[line.kind]} · {line.quantity.toLocaleString("fr-FR")} × {money(line.unit_price_cents)} HT · TVA{" "}
                {percent(line.vat_rate_bp)}
              </span>
            </li>
          ))}
        </ul>
        <div className="hidden sm:block print:block">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b border-border text-left text-sm text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">Désignation</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Qté</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">Prix HT</th>
                <th scope="col" className="py-2 pr-3 text-right font-medium">TVA</th>
                <th scope="col" className="py-2 text-right font-medium">Total HT</th>
              </tr>
            </thead>
            <tbody>
              {version.lines.map((line) => (
                <tr key={line.position} className="border-b border-border">
                  <td className="py-2 pr-3">
                    <span className="block">{line.label}</span>
                    <span className="block text-muted-foreground">{LINE_KIND_LABEL[line.kind]}</span>
                  </td>
                  <td className="py-2 pr-3 text-right">{line.quantity.toLocaleString("fr-FR")}</td>
                  <td className="py-2 pr-3 text-right">{money(line.unit_price_cents)}</td>
                  <td className="py-2 pr-3 text-right">{percent(line.vat_rate_bp)}</td>
                  <td className="py-2 text-right">{money(line.total_cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <dl className="ml-auto grid w-full max-w-xs grid-cols-[1fr_auto] gap-y-1 tabular-nums [&>dt]:pr-6">
          <dt>Total HT</dt>
          <dd className="text-right">{money(version.subtotal_cents)}</dd>
          <dt>TVA</dt>
          <dd className="text-right">{money(version.vat_cents)}</dd>
          <dt className={withTravel ? undefined : "font-semibold"}>Total du devis TTC</dt>
          <dd className={withTravel ? "text-right" : "text-right font-semibold"}>{money(version.total_cents)}</dd>
          {withTravel ? (
            <>
              <dt>Déplacement</dt>
              <dd className="text-right">{money(version.travel_fee_cents)}</dd>
              <dt className="mt-2 border-t-[1.5px] border-foreground pt-2 text-lg font-bold">Total à payer</dt>
              <dd className="mt-2 border-t-[1.5px] border-foreground pt-2 text-right text-lg font-bold">
                {money(version.total_with_travel_fee_cents)}
              </dd>
            </>
          ) : null}
        </dl>

        {version.note ? (
          <p className="whitespace-pre-line border-t border-border pt-4 text-muted-foreground">{version.note}</p>
        ) : null}
        {!withTravel ? (
          <p className="text-muted-foreground">
            Frais de déplacement ({money(version.travel_fee_cents)}) facturés à part.
          </p>
        ) : null}
      </article>
    </div>
  );
}
