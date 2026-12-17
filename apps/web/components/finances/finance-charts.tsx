"use client";

import { formatCents } from "@/lib/quote";
import { monthLabel, type FinanceBreakdown, type FinanceMonth } from "@/lib/finances/types";
import { cn } from "@/lib/utils";

// Graphiques des finances : camembert de la répartition du mois par nature, tableau des 12 derniers mois.
// SVG et tableau HTML, sans bibliothèque ; couleurs du thème (--chart-1 à --chart-4), valeurs toujours écrites.

const SLICES: { key: keyof FinanceBreakdown; label: string; color: string }[] = [
  { key: "travel_cents", label: "Déplacements", color: "var(--chart-1)" },
  { key: "parts_cents", label: "Pièces", color: "var(--chart-2)" },
  { key: "labor_cents", label: "Main-d'œuvre", color: "var(--chart-3)" },
  { key: "other_cents", label: "Autres", color: "var(--chart-4)" },
];

const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

/** Camembert (anneau) : circonférence 100, chaque part est un trait de la longueur de son pourcentage. */
export function BreakdownPie({ breakdown }: { breakdown: FinanceBreakdown }) {
  const slices = SLICES.map((s) => ({ ...s, value: breakdown[s.key] })).filter((s) => s.value > 0);
  const total = slices.reduce((t, s) => t + s.value, 0);
  const arcs = slices.map((s, index) => {
    const start = slices.slice(0, index).reduce((t, p) => t + (p.value / total) * 100, 0);
    return { ...s, length: (s.value / total) * 100, offset: 25 - start };
  });
  return (
    <div className="flex flex-col items-center gap-6 sm:flex-row sm:items-center sm:gap-10">
      <svg
        viewBox="0 0 42 42"
        role="img"
        aria-label={`Répartition : ${slices.map((s) => `${s.label} ${percent(s.value, total)} %`).join(", ")}`}
        className="size-44 shrink-0"
      >
        <circle cx="21" cy="21" r="15.915" fill="none" stroke="var(--muted)" strokeWidth="7" />
        {arcs.map((a) => (
          <circle
            key={a.key}
            cx="21"
            cy="21"
            r="15.915"
            fill="none"
            stroke={a.color}
            strokeWidth="7"
            strokeDasharray={`${a.length} ${100 - a.length}`}
            strokeDashoffset={a.offset}
          />
        ))}
        {arcs.length > 1
          ? arcs.map((a) => (
              <line
                key={`sep-${a.key}`}
                x1="21"
                y1="1.5"
                x2="21"
                y2="9"
                stroke="var(--card)"
                strokeWidth="0.8"
                transform={`rotate(${(25 - a.offset) * 3.6} 21 21)`}
              />
            ))
          : null}
      </svg>
      <ul className="flex w-full flex-col gap-3">
        {slices.map((s) => (
          <li key={s.key} className="flex items-center justify-between gap-3">
            <span className="flex items-center gap-2">
              <span aria-hidden="true" className="size-3 shrink-0 rounded-full" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
            <span className="tabular-nums">
              <span className="font-medium">{formatCents(s.value)}</span>
              <span className="ml-2 inline-block w-11 text-right text-sm text-muted-foreground">
                {percent(s.value, total)} %
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const shortMonth = (month: string) => {
  const label = monthLabel(month);
  return label.charAt(0).toUpperCase() + label.slice(1);
};

/** Tableau des 12 derniers mois (du plus récent au plus ancien), barre proportionnelle au plus gros mois. */
export function HistoryTable({
  history,
  net,
  selected,
  onSelect,
}: {
  history: FinanceMonth[];
  net: boolean;
  selected: string;
  onSelect: (month: string) => void;
}) {
  const value = (m: FinanceMonth) => (net ? (m.net_total_cents ?? m.total_cents) : m.total_cents);
  const max = Math.max(1, ...history.map(value));
  const rows = [...history].reverse();
  return (
    <table className="w-full border-collapse text-left">
      <caption className="sr-only">Total par mois sur les 12 derniers mois</caption>
      <thead>
        <tr className="border-b border-border text-sm text-muted-foreground">
          <th scope="col" className="py-2 pr-3 font-medium">Mois</th>
          <th scope="col" className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Déplacements</th>
          <th scope="col" className="hidden py-2 pr-3 text-right font-medium sm:table-cell">Réparations</th>
          <th scope="col" className="py-2 text-right font-medium">{net ? "Perçu" : "Total"}</th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border">
        {rows.map((m) => {
          const current = m.month === selected;
          return (
            <tr key={m.month} className={cn(current && "bg-muted")}>
              <th scope="row" className="py-1 pr-3 font-normal">
                <button
                  type="button"
                  aria-current={current ? "true" : undefined}
                  onClick={() => onSelect(m.month)}
                  className="flex min-h-11 w-full flex-col items-start justify-center rounded-md px-2 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className={cn(current && "font-medium")}>{shortMonth(m.month)}</span>
                  <span className="text-sm text-muted-foreground">
                    {m.count} opération{m.count > 1 ? "s" : ""}
                  </span>
                </button>
              </th>
              <td className="hidden py-1 pr-3 text-right tabular-nums sm:table-cell">{formatCents(m.travel_cents)}</td>
              <td className="hidden py-1 pr-3 text-right tabular-nums sm:table-cell">{formatCents(m.repair_cents)}</td>
              <td className="py-1 text-right">
                <span className="block font-medium tabular-nums">{formatCents(value(m))}</span>
                <span aria-hidden="true" className="mt-1 ml-auto block h-1.5 w-24 overflow-hidden rounded-full bg-muted sm:w-32">
                  <span
                    className="block h-full rounded-full bg-chart-2"
                    style={{ width: `${(value(m) / max) * 100}%` }}
                  />
                </span>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
