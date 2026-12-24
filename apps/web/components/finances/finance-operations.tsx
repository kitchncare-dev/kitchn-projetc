"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { RowsSkeleton } from "@/components/ui/fronton";
import { Panel } from "@/components/ui/panel";
import { RowList, RowMeta, RowTitle, rowLinkClass } from "@/components/ui/row-list";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import {
  FINANCE_EXPORT_BFF_PATH,
  FINANCE_OPERATIONS_BFF_PATH,
  FINANCE_OPERATIONS_PAGE,
  KIND_LABEL,
  financeOperationsKey,
  financeStaleTime,
  type FinanceOperationsPage,
  type FinanceSide,
} from "@/lib/finances/types";
import { formatCents } from "@/lib/quote";

// Onglet « Opérations » : lu seulement à l'ouverture de l'onglet, 20 lignes à la fois (pagination de l'API).
// L'export CSV est un simple lien : le fichier est produit par l'API au clic, rien n'est gardé dans la page.

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  timeZone: "Europe/Paris",
});

export function FinanceOperations({
  side,
  ownerId,
  month,
  count,
  net,
}: {
  side: FinanceSide;
  ownerId: string;
  month: string;
  /** Nombre d'opérations du mois, connu par le résumé : titre affiché avant la première page. */
  count: number;
  net: boolean;
}) {
  const offline = useIsOffline();
  const technician = side === "technician";
  const query = useInfiniteQuery({
    queryKey: financeOperationsKey(side, ownerId, month),
    queryFn: ({ pageParam, signal }) =>
      bffGet<FinanceOperationsPage>(`${FINANCE_OPERATIONS_BFF_PATH[side]}?month=${month}&offset=${pageParam}`, signal),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total && last.items.length > 0 ? loaded : undefined;
    },
    staleTime: financeStaleTime(month),
  });

  const total = query.data?.pages.at(-1)?.total ?? count;
  const rows = query.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <Panel
      id="operations"
      title={`${total} opération${total > 1 ? "s" : ""}`}
      action={
        <a
          href={`${FINANCE_EXPORT_BFF_PATH[side]}?month=${month}`}
          download={`${technician ? "recettes" : "depenses"}-${month}.csv`}
          aria-disabled={offline || undefined}
          className={buttonVariants({
            variant: "outline",
            className: offline ? "pointer-events-none border-border text-muted-foreground" : undefined,
          })}
        >
          <Download aria-hidden="true" />
          Exporter en CSV
        </a>
      }
    >
      {!query.data ? (
        query.isError || offline ? (
          <EmptyState
            title={offline ? "Opérations pas encore consultées" : "Opérations indisponibles"}
            action={
              offline ? undefined : (
                <Button variant="outline" onPress={() => void query.refetch()}>
                  Réessayer
                </Button>
              )
            }
          >
            {offline ? "Elles s'afficheront au retour du réseau." : "Le chargement a échoué. Réessayez dans un instant."}
          </EmptyState>
        ) : (
          <RowsSkeleton rows={Math.min(count, 5) || 3} />
        )
      ) : (
        <>
          <RowList>
            {rows.map((o) => (
              <li key={o.id}>
                <Link
                  href={technician ? `/technicien/affectations/${o.assignment_id}` : `/demandes/${o.service_request_id}`}
                  className={rowLinkClass}
                >
                  <span className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 md:grid-cols-[6rem_minmax(0,1.2fr)_minmax(0,1fr)_auto]">
                    <span className="hidden text-sm text-muted-foreground md:block">{dayFormat.format(new Date(o.occurred_at))}</span>
                    <span className="flex min-w-0 flex-col gap-0.5">
                      <RowTitle className="truncate">{o.equipment_name}</RowTitle>
                      <RowMeta className="truncate">
                        <span className="md:hidden">{dayFormat.format(new Date(o.occurred_at))} · </span>
                        {KIND_LABEL[o.kind]}
                      </RowMeta>
                    </span>
                    <span className="hidden truncate text-sm text-muted-foreground md:block">{o.establishment_name}</span>
                    <span className="flex flex-col items-end gap-0.5">
                      <span className="font-semibold tabular-nums">
                        {formatCents(net ? (o.net_cents ?? o.amount_cents) : o.amount_cents)}
                      </span>
                      <RowMeta>À prélever</RowMeta>
                    </span>
                  </span>
                </Link>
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
              {query.isFetchingNextPage
                ? "Chargement…"
                : `Afficher plus (${Math.min(FINANCE_OPERATIONS_PAGE, total - rows.length)} sur ${total - rows.length})`}
            </Button>
          ) : null}
        </>
      )}
    </Panel>
  );
}
