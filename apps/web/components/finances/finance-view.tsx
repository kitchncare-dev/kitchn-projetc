"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { Panel } from "@/components/ui/panel";

import { BreakdownPie } from "./finance-charts";
import { FinanceHistory } from "./finance-history";
import { FinanceOperations } from "./finance-operations";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import {
  FINANCE_BFF_PATH,
  currentMonth,
  financeKey,
  financeStaleTime,
  monthLabel,
  shiftMonth,
  type FinanceGroups,
  type FinancePage,
  type FinanceSide,
} from "@/lib/finances/types";
import { formatCents } from "@/lib/quote";
import { cn } from "@/lib/utils";

// Finances (F17, avant paiement) : dépenses du restaurateur ou recettes du technicien, mois par mois.
// Montants engagés (déplacement dû, devis accepté), tous « à prélever » tant que le paiement n'existe pas.
// En cache (ADR 0013) : chaque mois déjà ouvert reste lisible hors ligne.
// Allègement des requêtes : le résumé ne porte que des agrégats (totaux, répartition, 5 premiers groupes) ;
// les opérations et l'historique ne sont lus qu'à l'ouverture de leur onglet, page par page ; l'export est
// produit par l'API au clic ; un mois terminé n'est pas relu avant une heure.

type View = "paid" | "net";
type Tab = "summary" | "operations" | "history";

const TABS: { value: Tab; label: string }[] = [
  { value: "summary", label: "Résumé" },
  { value: "operations", label: "Opérations" },
  { value: "history", label: "Historique" },
];

export function FinanceView({
  side,
  ownerId,
  initial,
}: {
  side: FinanceSide;
  ownerId: string;
  initial: FinancePage | null;
}) {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const thisMonth = initial?.month ?? currentMonth();
  const [month, setMonth] = useState(thisMonth);
  const [view, setView] = useState<View>("net");
  const [tab, setTab] = useState<Tab>("summary");
  const isInitial = initial !== null && month === initial.month;

  const query = useQuery({
    queryKey: financeKey(side, ownerId, month),
    queryFn: ({ signal }) => bffGet<FinancePage>(`${FINANCE_BFF_PATH[side]}?month=${month}`, signal),
    initialData: isInitial ? initial : undefined,
    initialDataUpdatedAt: isInitial ? initial.fetchedAt : undefined,
    staleTime: financeStaleTime(month),
  });
  const updatedAt = query.dataUpdatedAt;
  useEffect(() => {
    if (initial && initial.fetchedAt > updatedAt && month === initial.month)
      queryClient.setQueryData(financeKey(side, ownerId, initial.month), initial, { updatedAt: initial.fetchedAt });
  }, [initial, updatedAt, queryClient, side, ownerId, month]);

  const data = query.data;
  const technician = side === "technician";
  const net = technician && view === "net";

  function openMonth(next: string) {
    setMonth(next);
    setTab("summary");
  }

  const monthState = !data ? (
    query.isError || offline ? (
      <div className="flex flex-col items-start gap-3" role="alert">
        <p className="text-muted-foreground">
          {offline ? "Ce mois n'a pas encore été consulté sur cet appareil." : "Finances indisponibles pour le moment."}
        </p>
        {offline ? null : (
          <Button variant="outline" className="h-11 px-4" onPress={() => void query.refetch()}>
            Réessayer
          </Button>
        )}
      </div>
    ) : (
      <FinanceSkeleton />
    )
  ) : null;

  const empty =
    data && data.operations_count === 0 ? (
      <div className="flex flex-col items-start gap-3">
        <p className="text-muted-foreground">
          {technician ? "Aucune recette en " : "Aucune dépense en "}
          {monthLabel(data.month)}.
        </p>
        <Link
          href={technician ? "/technicien/propositions" : "/demandes/nouvelle"}
          className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
        >
          {technician ? "Voir les propositions" : "Nouvelle demande"}
        </Link>
      </div>
    ) : null;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-4">
        <Tabs value={tab} onChange={setTab} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          {tab === "history" ? null : <MonthSwitch month={month} max={thisMonth} onChange={setMonth} />}
          {technician ? <ViewSwitch value={view} onChange={setView} /> : null}
        </div>
      </div>

      <div role="tabpanel" id={`finances-${tab}`} aria-labelledby={`onglet-${tab}`} className="flex flex-col gap-8">
        {tab === "history" ? (
          <FinanceHistory side={side} ownerId={ownerId} net={net} onOpen={openMonth} />
        ) : monthState ? (
          monthState
        ) : !data ? null : tab === "summary" ? (
          <>
            <Totals data={data} net={net} technician={technician} />
            {empty ?? (
              <>
                <Panel id="repartition" title="Répartition">
                  <BreakdownPie breakdown={data.breakdown} />
                </Panel>
                {data.by_establishment ? (
                  <Groups id="par-etablissement" title="Par établissement" groups={data.by_establishment} />
                ) : null}
                {data.by_equipment ? (
                  <Groups id="par-equipement" title="Par équipement" groups={data.by_equipment} />
                ) : null}
              </>
            )}
          </>
        ) : (
          (empty ?? (
            <FinanceOperations
              side={side}
              ownerId={ownerId}
              month={data.month}
              count={data.operations_count}
              net={net}
            />
          ))
        )}
      </div>
    </div>
  );
}

function Totals({ data, net, technician }: { data: FinancePage; net: boolean; technician: boolean }) {
  const total = net ? (data.net_total_cents ?? data.total_cents) : data.total_cents;
  const previous = net ? (data.previous_net_total_cents ?? data.previous_total_cents) : data.previous_total_cents;
  const travel = net ? (data.net_travel_cents ?? data.travel_cents) : data.travel_cents;
  const change = previous > 0 ? Math.round(((total - previous) / previous) * 100) : null;
  const previousLabel = monthLabel(shiftMonth(data.month, -1)).split(" ")[0];
  return (
    <section aria-labelledby="total" className="flex flex-col gap-4 border-b border-border pb-8">
      <div>
        <h2 id="total" className="text-sm font-medium text-muted-foreground">
          {technician ? (net ? "Perçu" : "Payé par vos clients") : "Total TTC"}
        </h2>
        <p className="font-heading text-3xl font-bold tracking-tight tabular-nums">{formatCents(total)}</p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {change === null
            ? `${formatCents(previous)} en ${previousLabel}`
            : `${change > 0 ? "+" : ""}${change} % par rapport à ${previousLabel} (${formatCents(previous)})`}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
        <Amount label="Déplacements" cents={travel} />
        <Amount label="Réparations TTC" cents={data.repair_cents} />
        <Amount label="Réparations HT" cents={data.repair_subtotal_cents} />
        <Amount label="TVA des réparations" cents={data.repair_vat_cents} />
      </dl>
    </section>
  );
}

function Amount({ label, cents }: { label: string; cents: number }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-base font-medium tabular-nums">{formatCents(cents)}</dd>
    </div>
  );
}

function Groups({ id, title, groups }: { id: string; title: string; groups: FinanceGroups }) {
  const others = groups.others;
  return (
    <Panel id={id} title={title}>
      <ul className="divide-y divide-border">
        {groups.items.map((g) => (
          <li key={g.id} className="flex min-h-14 items-center justify-between gap-3 px-2 py-3">
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{g.name}</span>
              {/* Le nombre d'opérations d'abord : coupé en fin de ligne, il devenait « 4 o… ». */}
              <span className="block truncate text-sm text-muted-foreground">
                {[`${g.count} opération${g.count > 1 ? "s" : ""}`, g.detail].filter(Boolean).join(" · ")}
              </span>
            </span>
            <span className="shrink-0 font-medium tabular-nums">{formatCents(g.total_cents)}</span>
          </li>
        ))}
        {others ? (
          <li className="flex min-h-14 items-center justify-between gap-3 px-2 py-3 text-muted-foreground">
            <span>Autres ({others.count})</span>
            <span className="shrink-0 font-medium tabular-nums">{formatCents(others.total_cents)}</span>
          </li>
        ) : null}
      </ul>
    </Panel>
  );
}

function MonthSwitch({ month, max, onChange }: { month: string; max: string; onChange: (month: string) => void }) {
  const atMax = month >= max;
  const iconButton =
    "inline-flex size-11 items-center justify-center rounded-full bg-muted text-foreground hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={iconButton}
        aria-label="Mois précédent"
        onClick={() => onChange(shiftMonth(month, -1))}
      >
        <ChevronLeft aria-hidden="true" className="size-5" />
      </button>
      <p aria-live="polite" className="min-w-36 text-center font-heading text-lg font-semibold first-letter:uppercase">
        {monthLabel(month)}
      </p>
      <button
        type="button"
        className={iconButton}
        aria-label="Mois suivant"
        disabled={atMax}
        onClick={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronRight aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}

const VIEWS: { value: View; label: string }[] = [
  { value: "net", label: "Perçu" },
  { value: "paid", label: "Payé par le client" },
];

function Tabs({ value, onChange }: { value: Tab; onChange: (tab: Tab) => void }) {
  return (
    <div
      role="tablist"
      aria-label="Finances"
      className="grid grid-cols-3 gap-1 rounded-full bg-muted p-1 sm:w-fit"
      onKeyDown={(event) => {
        // Flèches gauche et droite : onglet voisin (motif ARIA des onglets)
        const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        const index = (TABS.findIndex((t) => t.value === value) + step + TABS.length) % TABS.length;
        onChange(TABS[index].value);
        document.getElementById(`onglet-${TABS[index].value}`)?.focus();
      }}
    >
      {TABS.map((t) => {
        const selected = t.value === value;
        return (
          <button
            key={t.value}
            id={`onglet-${t.value}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`finances-${t.value}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(t.value)}
            className={cn(
              "flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:px-5",
              selected ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

function ViewSwitch({ value, onChange }: { value: View; onChange: (view: View) => void }) {
  return (
    <div role="group" aria-label="Montants affichés" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
      {VIEWS.map((choice) => {
        const checked = choice.value === value;
        return (
          <button
            key={choice.value}
            type="button"
            aria-pressed={checked}
            onClick={() => onChange(choice.value)}
            className={cn(
              "flex min-h-11 items-center justify-center rounded-full px-3 text-sm font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none sm:px-4",
              checked ? "bg-card text-foreground ring-1 ring-border" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {choice.label}
          </button>
        );
      })}
    </div>
  );
}

export function FinanceSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-8">
      <div className="h-28 animate-pulse rounded-xl bg-muted" />
      <div className="h-64 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}
