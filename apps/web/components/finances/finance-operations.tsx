"use client";

import Link from "next/link";
import { useInfiniteQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Panel } from "@/components/ui/panel";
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
import { cn } from "@/lib/utils";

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
  const exportLink = (
    <a
      href={`${FINANCE_EXPORT_BFF_PATH[side]}?month=${month}`}
      download={`${technician ? "recettes" : "depenses"}-${month}.csv`}
      aria-disabled={offline || undefined}
      className={cn(
        buttonVariants({ variant: "outline" }),
        "h-11 gap-2 px-4",
        offline && "pointer-events-none opacity-50",
      )}
    >
      <Download aria-hidden="true" className="size-4" />
      Exporter
    </a>
  );

  return (
    <Panel id="operations" title={`${total} opération${total > 1 ? "s" : ""}`} action={exportLink}>
      {!query.data ? (
        query.isError || offline ? (
          <div className="flex flex-col items-start gap-3" role="alert">
            <p className="text-muted-foreground">
              {offline
                ? "Ces opérations n'ont pas encore été consultées sur cet appareil."
                : "Opérations indisponibles pour le moment."}
            </p>
            {offline ? null : (
              <Button variant="outline" className="h-11 px-4" onPress={() => void query.refetch()}>
                Réessayer
              </Button>
            )}
          </div>
        ) : (
          <OperationsSkeleton rows={Math.min(count, 5) || 3} />
        )
      ) : (
        <>
          <ul className="divide-y divide-border">
            {rows.map((o) => (
              <li key={o.id}>
                <Link
                  href={
                    technician ? `/technicien/affectations/${o.assignment_id}` : `/demandes/${o.service_request_id}`
                  }
                  className="flex min-h-16 items-center justify-between gap-3 rounded-md px-2 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium">{o.equipment_name}</span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {[dayFormat.format(new Date(o.occurred_at)), KIND_LABEL[o.kind], o.establishment_name]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="shrink-0 text-right">
                    <span className="block font-medium tabular-nums">
                      {formatCents(net ? (o.net_cents ?? o.amount_cents) : o.amount_cents)}
                    </span>
                    <span className="block text-sm text-muted-foreground">À prélever</span>
                  </span>
                </Link>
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

function OperationsSkeleton({ rows }: { rows: number }) {
  return (
    <ul aria-hidden="true" className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <li key={i} className="flex min-h-16 items-center justify-between gap-3 px-2 py-3">
          <span className="flex flex-col gap-2">
            <span className="h-4 w-40 animate-pulse rounded-md bg-muted" />
            <span className="h-3 w-28 animate-pulse rounded-md bg-muted" />
          </span>
          <span className="h-4 w-16 animate-pulse rounded-md bg-muted" />
        </li>
      ))}
    </ul>
  );
}
