import { LINE_KIND_LABEL, formatCents, type Quote } from "@/lib/quote";

// Détail d'un devis : lignes, puis totaux calculés par l'API. Même présentation pour le restaurateur (R03) et le
// technicien (T13). `total` : la somme mise en avant au bas du devis, quand elle a un sens pour la personne.

export function QuoteBreakdown({
  version,
  total,
}: {
  version: Quote["version"];
  total?: { label: string; cents: number } | null;
}) {
  const money = (cents: number) => formatCents(cents, version.currency);
  return (
    <>
      <ul className="divide-y divide-border border-y border-border">
        {version.lines.map((line) => (
          <li key={line.position} className="flex items-start justify-between gap-4 py-3">
            <span className="min-w-0">
              <span className="block font-medium">{line.label}</span>
              <span className="block text-sm text-muted-foreground">
                {LINE_KIND_LABEL[line.kind]} · {String(line.quantity).replace(".", ",")} × {money(line.unit_price_cents)} HT
              </span>
            </span>
            <span className="shrink-0">{money(line.total_cents)}</span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1.5 text-sm">
        {(
          [
            ["Total HT", version.subtotal_cents],
            ["TVA", version.vat_cents],
            ["Réparation TTC", version.total_cents],
            ["Déplacement", version.travel_fee_cents],
          ] as const
        ).map(([label, cents]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd>{money(cents)}</dd>
          </div>
        ))}
        {total ? (
          <div className="mt-1 flex items-baseline justify-between gap-4 border-t-[1.5px] border-foreground pt-3">
            <dt className="text-base font-semibold">{total.label}</dt>
            <dd className="font-heading text-2xl font-bold">{money(total.cents)}</dd>
          </div>
        ) : null}
      </dl>
    </>
  );
}
