"use client";

import { useInfiniteQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import {
  FINANCE_HISTORY_BFF_PATH,
  financeHistoryKey,
  monthLabel,
  type FinanceHistoryPage,
  type FinanceMonth,
  type FinanceSide,
} from "@/lib/finances/types";
import { formatCents } from "@/lib/quote";

// Historique par mois (onglet « Historique ») : chargé seulement à l'ouverture de l'onglet, six mois à la fois,
// du plus récent au plus ancien ; l'API s'arrête au premier mois d'activité (pas de mois vides avant le début).

const title = (month: string) => {
  const label = monthLabel(month);
  return label.charAt(0).toUpperCase() + label.slice(1);
};

export function FinanceHistory({
  side,
  ownerId,
  net,
  onOpen,
}: {
  side: FinanceSide;
  ownerId: string;
  net: boolean;
  onOpen: (month: string) => void;
}) {
  const offline = useIsOffline();
  const query = useInfiniteQuery({
    queryKey: financeHistoryKey(side, ownerId),
    queryFn: ({ pageParam, signal }) =>
      bffGet<FinanceHistoryPage>(
        pageParam ? `${FINANCE_HISTORY_BFF_PATH[side]}?before=${pageParam}` : FINANCE_HISTORY_BFF_PATH[side],
        signal,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_before,
    // Les totaux par mois changent peu : relus au plus toutes les 5 minutes.
    staleTime: 5 * 60_000,
  });

  if (!query.data) {
    return query.isError || offline ? (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="text-muted-foreground">
          {offline ? "Historique pas encore consulté sur cet appareil." : "Historique indisponible pour le moment."}
        </p>
        {offline ? null : (
          <Button variant="outline" className="h-11 px-4" onPress={() => void query.refetch()}>
            Réessayer
          </Button>
        )}
      </div>
    ) : (
      <HistorySkeleton />
    );
  }

  const months = query.data.pages.flatMap((page) => page.items);
  if (months.length === 0)
    return <p className="text-muted-foreground">{side === "technician" ? "Aucune recette pour le moment." : "Aucune dépense pour le moment."}</p>;

  const value = (m: FinanceMonth) => (net ? (m.net_total_cents ?? m.total_cents) : m.total_cents);
  const max = Math.max(1, ...months.map(value));
  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-border">
        {months.map((m) => (
          <li key={m.month}>
            <button
              type="button"
              onClick={() => onOpen(m.month)}
              className="flex min-h-16 w-full items-center justify-between gap-4 rounded-md px-2 py-3 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              <span className="min-w-0">
                <span className="block font-medium">{title(m.month)}</span>
                <span className="block text-sm text-muted-foreground tabular-nums">
                  {m.count === 0
                    ? "Aucune opération"
                    : `${m.count} opération${m.count > 1 ? "s" : ""} · déplacements ${formatCents(m.travel_cents)} · réparations ${formatCents(m.repair_cents)}`}
                </span>
              </span>
              <span className="shrink-0 text-right">
                <span className="block font-medium tabular-nums">{formatCents(value(m))}</span>
                <span aria-hidden="true" className="mt-1 ml-auto block h-1.5 w-20 overflow-hidden rounded-full bg-muted sm:w-28">
                  <span className="block h-full rounded-full bg-chart-2" style={{ width: `${(value(m) / max) * 100}%` }} />
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {query.hasNextPage ? (
        <Button
          variant="outline"
          className="h-11 w-full px-4 sm:w-fit"
          isDisabled={query.isFetchingNextPage || offline}
          onPress={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Chargement…" : "Mois précédents"}
        </Button>
      ) : null}
    </div>
  );
}

function HistorySkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-16 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}
