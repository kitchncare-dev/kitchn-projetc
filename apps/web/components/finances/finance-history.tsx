"use client";

import { useInfiniteQuery } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { RowsSkeleton } from "@/components/ui/fronton";
import { RowList, rowLinkClass } from "@/components/ui/row-list";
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
import { cn } from "@/lib/utils";

import { Measure } from "./finance-charts";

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
      <EmptyState
        title={offline ? "Historique pas encore consulté" : "Historique indisponible"}
        action={
          offline ? undefined : (
            <Button variant="outline" onPress={() => void query.refetch()}>
              Réessayer
            </Button>
          )
        }
      >
        {offline ? "Il s’affichera au retour du réseau." : "Le chargement a échoué. Réessayez dans un instant."}
      </EmptyState>
    ) : (
      <RowsSkeleton rows={5} />
    );
  }

  const months = query.data.pages.flatMap((page) => page.items);
  if (months.length === 0)
    return (
      <EmptyState title={side === "technician" ? "Aucune recette pour le moment" : "Aucune dépense pour le moment"}>
        Chaque mois d’activité s’ajoute ici avec son total.
      </EmptyState>
    );

  const value = (m: FinanceMonth) => (net ? (m.net_total_cents ?? m.total_cents) : m.total_cents);
  const max = Math.max(1, ...months.map(value));
  return (
    <div className="flex flex-col gap-4">
      <RowList>
        {months.map((m) => (
          <li key={m.month}>
            <button type="button" onClick={() => onOpen(m.month)} className={cn(rowLinkClass, "w-full cursor-pointer text-left")}>
              <Measure
                name={title(m.month)}
                amount={formatCents(value(m))}
                value={value(m)}
                max={max}
                detail={
                  m.count === 0
                    ? ["Aucune opération"]
                    : [
                        `${m.count} opération${m.count > 1 ? "s" : ""}`,
                        `déplacements ${formatCents(m.travel_cents)}`,
                        `réparations ${formatCents(m.repair_cents)}`,
                      ]
                }
              />
            </button>
          </li>
        ))}
      </RowList>
      {query.hasNextPage ? (
        <Button
          variant="outline"
          className="self-start"
          isDisabled={query.isFetchingNextPage || offline}
          onPress={() => void query.fetchNextPage()}
        >
          {query.isFetchingNextPage ? "Chargement…" : "Mois précédents"}
        </Button>
      ) : null}
    </div>
  );
}
