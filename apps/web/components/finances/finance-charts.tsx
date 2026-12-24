import { cn } from "cn";
import type { ReactNode } from "react";

import { RowMetaItems } from "@/components/ui/row-list";
import type { FinanceBreakdown } from "@/lib/finances/types";
import { formatCents } from "@/lib/quote";

// Montants comparés : une barre par ligne, toutes de la même couleur (`--chart`) et sur la même origine. Le nom et le
// montant sont toujours écrits, la barre ne sert qu'à comparer d'un coup d'œil : rien ne dépend de la couleur.
// Le rail gris est le total : 40 % du mois remplit 40 % du rail. Sans total (mois comparés entre eux), pas de rail.

const NATURES: { key: keyof FinanceBreakdown; label: string }[] = [
  { key: "travel_cents", label: "Déplacements" },
  { key: "parts_cents", label: "Pièces" },
  { key: "labor_cents", label: "Main-d’œuvre" },
  { key: "other_cents", label: "Autres" },
];

const percent = (part: number, total: number) => (total > 0 ? Math.round((part / total) * 100) : 0);

/** Contenu d'une ligne mesurée : nom, montant, barre. `value` et `total` (ou `max`) dans la même unité. */
export function Measure({
  name,
  detail,
  amount,
  value,
  muted = false,
  ...scale
}: {
  name: ReactNode;
  /** Précisions sous la barre, chacune entière. */
  detail?: (string | null | undefined)[];
  amount: ReactNode;
  value: number;
  muted?: boolean;
} & ({ total: number } | { max: number })) {
  const share = "total" in scale;
  const full = share ? scale.total : scale.max;
  return (
    <span className="flex w-full min-w-0 flex-col gap-1.5">
      <span className="flex items-baseline justify-between gap-4">
        <span className={cn("min-w-0 truncate font-semibold", muted && "font-normal text-muted-foreground")}>{name}</span>
        <span className="shrink-0 font-semibold tabular-nums">{amount}</span>
      </span>
      <span aria-hidden="true" className={cn("block h-2", share && "bg-muted")}>
        <span
          className={cn("block h-full rounded-r-md", muted ? "bg-input" : "bg-chart")}
          style={{ width: `${Math.max(full > 0 ? (value / full) * 100 : 0, value > 0 ? 1 : 0)}%` }}
        />
      </span>
      {detail ? <RowMetaItems items={detail} /> : null}
    </span>
  );
}

/** Répartition d'un mois par nature, de la plus forte à la plus faible. */
export function Breakdown({ breakdown }: { breakdown: FinanceBreakdown }) {
  const parts = NATURES.map(({ key, label }) => ({ key, label, value: breakdown[key] }))
    .filter((part) => part.value > 0)
    .sort((a, b) => b.value - a.value);
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <ul className="flex flex-col gap-5">
      {parts.map((part) => (
        <li key={part.key}>
          <Measure
            name={part.label}
            amount={
              <>
                <span className="mr-3 text-sm font-normal text-muted-foreground">{percent(part.value, total)} %</span>
                {formatCents(part.value)}
              </>
            }
            value={part.value}
            total={total}
          />
        </li>
      ))}
    </ul>
  );
}
