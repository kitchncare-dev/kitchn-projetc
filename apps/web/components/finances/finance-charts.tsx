"use client";

import { formatCents } from "@/lib/quote";
import type { FinanceBreakdown } from "@/lib/finances/types";

// Camembert de la répartition du mois par nature, en SVG, sans bibliothèque ; couleurs du thème (--chart-1 à --chart-4), valeurs toujours écrites.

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
