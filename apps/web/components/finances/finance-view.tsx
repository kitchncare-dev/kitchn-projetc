"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronLeft, ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { segmentClass, segmentedClass } from "@/components/ui/segmented";
import { tabClass } from "@/components/ui/tab-links";

import { Breakdown, Measure } from "./finance-charts";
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

  const total = data ? (net ? (data.net_total_cents ?? data.total_cents) : data.total_cents) : null;

  let content: ReactNode;
  if (tab === "history") content = <FinanceHistory side={side} ownerId={ownerId} net={net} onOpen={openMonth} />;
  else if (!data)
    content =
      query.isError || offline ? (
        <EmptyState
          title={offline ? "Mois pas encore consulté" : "Finances indisponibles"}
          action={
            offline ? undefined : (
              <Button variant="outline" onPress={() => void query.refetch()}>
                Réessayer
              </Button>
            )
          }
        >
          {offline ? "Il s'affichera au retour du réseau." : "Le chargement a échoué. Réessayez dans un instant."}
        </EmptyState>
      ) : (
        <RowsSkeleton />
      );
  else if (data.operations_count === 0)
    content = (
      <EmptyState
        title={`${technician ? "Aucune recette" : "Aucune dépense"} en ${monthLabel(data.month)}`}
        action={
          <Link href={technician ? "/technicien/propositions" : "/demandes/nouvelle"} className={buttonVariants({ variant: "outline" })}>
            {technician ? "Voir les propositions" : "Nouvelle demande"}
          </Link>
        }
      >
        Déplacements et devis acceptés s&apos;inscrivent ici dès qu&apos;ils sont dus.
      </EmptyState>
    );
  else if (tab === "operations")
    content = <FinanceOperations side={side} ownerId={ownerId} month={data.month} count={data.operations_count} net={net} />;
  else content = <Summary data={data} net={net} />;

  return (
    <>
      <Fronton
        title="Finances"
        action={<MonthSwitch month={month} max={thisMonth} onChange={setMonth} />}
        tabs={<Tabs value={tab} onChange={setTab} />}
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm text-muted-foreground">
              {technician ? (net ? "Perçu, après commission" : "Payé par vos clients") : "Total TTC"}
            </p>
            <p aria-live="polite" className="font-heading text-display leading-none font-extrabold tabular-nums">
              {total === null ? "–" : formatCents(total)}
            </p>
            <p className="mt-2 min-h-6 text-sm text-muted-foreground tabular-nums">{data ? <Change data={data} net={net} /> : null}</p>
          </div>
          {technician ? <ViewSwitch value={view} onChange={setView} /> : null}
        </div>
      </Fronton>
      <PageBody>
        <div role="tabpanel" id={`finances-${tab}`} aria-labelledby={`onglet-${tab}`} className="flex flex-col gap-10">
          {content}
        </div>
      </PageBody>
    </>
  );
}

/** Écart avec le mois précédent. */
function Change({ data, net }: { data: FinancePage; net: boolean }) {
  const total = net ? (data.net_total_cents ?? data.total_cents) : data.total_cents;
  const previous = net ? (data.previous_net_total_cents ?? data.previous_total_cents) : data.previous_total_cents;
  const change = previous > 0 ? Math.round(((total - previous) / previous) * 100) : null;
  const previousLabel = monthLabel(shiftMonth(data.month, -1)).split(" ")[0];
  return change === null
    ? `${formatCents(previous)} en ${previousLabel}`
    : `${change > 0 ? "+" : ""}${change} % par rapport à ${previousLabel} (${formatCents(previous)})`;
}

function Summary({ data, net }: { data: FinancePage; net: boolean }) {
  const travel = net ? (data.net_travel_cents ?? data.travel_cents) : data.travel_cents;
  return (
    <div className="grid gap-10 lg:grid-cols-2 lg:gap-x-14">
      <Panel id="repartition" title="Où va l'argent">
        <Breakdown breakdown={data.breakdown} />
      </Panel>
      <Panel id="detail" title="Hors taxes et TVA">
        <Plate
          items={[
            { label: "Déplacements", value: formatCents(travel) },
            { label: "Réparations TTC", value: formatCents(data.repair_cents) },
            { label: "Réparations HT", value: formatCents(data.repair_subtotal_cents) },
            { label: "TVA des réparations", value: formatCents(data.repair_vat_cents) },
          ]}
        />
      </Panel>
      {data.by_establishment ? <Groups id="par-etablissement" title="Par établissement" groups={data.by_establishment} /> : null}
      {data.by_equipment ? <Groups id="par-equipement" title="Par équipement" groups={data.by_equipment} /> : null}
    </div>
  );
}

function Groups({ id, title, groups }: { id: string; title: string; groups: FinanceGroups }) {
  const others = groups.others;
  const total = groups.items.reduce((sum, g) => sum + g.total_cents, others?.total_cents ?? 0);
  return (
    <Panel id={id} title={title}>
      <ul className="flex flex-col gap-5">
        {groups.items.map((g) => (
          <li key={g.id}>
            <Measure
              name={g.name}
              amount={formatCents(g.total_cents)}
              value={g.total_cents}
              total={total}
              // Le nombre d'opérations d'abord : coupé en fin de ligne, il devenait « 4 o… ».
              detail={[`${g.count} opération${g.count > 1 ? "s" : ""}`, g.detail].filter(Boolean).join(" · ")}
            />
          </li>
        ))}
        {others ? (
          <li>
            <Measure name={`Autres (${others.count})`} amount={formatCents(others.total_cents)} value={others.total_cents} total={total} muted />
          </li>
        ) : null}
      </ul>
    </Panel>
  );
}

function MonthSwitch({ month, max, onChange }: { month: string; max: string; onChange: (month: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-1 rounded-md bg-muted">
      <Button variant="ghost" size="icon" aria-label="Mois précédent" onPress={() => onChange(shiftMonth(month, -1))}>
        <ChevronLeft aria-hidden="true" />
      </Button>
      <p aria-live="polite" className="min-w-36 text-center font-semibold first-letter:uppercase">
        {monthLabel(month)}
      </p>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Mois suivant"
        isDisabled={month >= max}
        onPress={() => onChange(shiftMonth(month, 1))}
      >
        <ChevronRight aria-hidden="true" />
      </Button>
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
      className="flex"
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
            className={tabClass(selected)}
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
    <div role="group" aria-label="Montants affichés" className={cn(segmentedClass, "sm:w-fit")}>
      {VIEWS.map((choice) => (
        <button
          key={choice.value}
          type="button"
          aria-pressed={choice.value === value}
          onClick={() => onChange(choice.value)}
          className={segmentClass(choice.value === value)}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
