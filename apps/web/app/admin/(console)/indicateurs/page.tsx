import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ChevronLeft, ChevronRight } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { Panel } from "@/components/ui/panel";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import {
  formatChange,
  formatCount,
  formatDuration,
  formatRate,
  formatRating,
  KPI_PERMISSION,
  type PeriodKpis,
  type PlatformKpis,
} from "@/lib/admin/kpis";
import { fetchPlatformKpis } from "@/lib/admin/kpis-server";
import { currentMonth, MONTH_PATTERN, monthLabel, shiftMonth } from "@/lib/finances/types";
import { formatCents } from "@/lib/quote";

// A04 : indicateurs de la plateforme (F29, docs/web/pages-admin.md), avec `admin:analytics.read`. Mois choisi dans
// l'adresse (`?mois=AAAA-MM`), comparé au mois précédent ; « En ce moment » ne dépend pas du mois. Tout est calculé
// par l'API ; les montants sont engagés, pas encore encaissés (le paiement, F17, n'existe pas).

export const metadata: Metadata = { title: "Indicateurs" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const shortMonthFormat = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
/** « nov. » */
function shortMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return shortMonthFormat.format(new Date(Date.UTC(year, m - 1, 1)));
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Une ligne : libellé (et précision), valeur, puis écart avec le mois précédent. */
function Row({ label, detail, value, change }: { label: string; detail?: string; value: string; change?: string }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 py-3">
      <dt className="min-w-0 flex-1">
        <span className="block">{label}</span>
        {detail ? <span className="block text-sm text-muted-foreground">{detail}</span> : null}
      </dt>
      <dd className="shrink-0 text-right">
        <span className="block font-medium tabular-nums">{value}</span>
        {change ? <span className="block text-sm text-muted-foreground tabular-nums">{change}</span> : null}
      </dd>
    </div>
  );
}

function MonthSwitch({ month, max }: { month: string; max: string }) {
  const iconButton =
    "inline-flex size-11 items-center justify-center rounded-full bg-muted text-foreground hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";
  const next = shiftMonth(month, 1);
  return (
    <nav aria-label="Choisir le mois" className="flex items-center gap-2">
      <Link href={`/admin/indicateurs?mois=${shiftMonth(month, -1)}`} className={iconButton} aria-label="Mois précédent">
        <ChevronLeft aria-hidden="true" className="size-5" />
      </Link>
      <p className="min-w-36 text-center font-heading text-lg font-semibold first-letter:uppercase">{monthLabel(month)}</p>
      {next <= max ? (
        <Link href={`/admin/indicateurs?mois=${next}`} className={iconButton} aria-label="Mois suivant">
          <ChevronRight aria-hidden="true" className="size-5" />
        </Link>
      ) : (
        <span aria-hidden="true" className={`${iconButton} opacity-40`}>
          <ChevronRight className="size-5" />
        </span>
      )}
    </nav>
  );
}

function Sections({ data }: { data: PlatformKpis }) {
  const { current: c, previous: p, now } = data;
  const previousName = shortMonth(data.previous_month);
  // Écart (nombres, montants) ou valeur du mois précédent (délais, taux, notes)
  const vs = (change: string) => (change === "=" ? `identique à ${previousName}` : `${change} par rapport à ${previousName}`);
  const before = (value: string) => `${previousName} : ${value}`;
  const count = (pick: (k: PeriodKpis) => number) => vs(formatChange(pick(c), pick(p)));
  const money = (pick: (k: PeriodKpis) => number) => vs(formatChange(pick(c), pick(p), true));
  const decided = c.quality.quotes_accepted + c.quality.quotes_declined;
  const empty = c.requests.submitted === 0 && c.amounts.total_cents === 0 && c.quality.reviews_count === 0;

  return (
    <div className="flex flex-col gap-6">
      <Panel id="now-title" title="En ce moment" description="Indépendant du mois choisi.">
        <dl className="divide-y divide-border">
          <Row
            label="Techniciens en ligne"
            detail="Selon leurs horaires ou le bouton « en ligne »"
            value={`${formatCount(now.technicians_online)} sur ${formatCount(now.technicians_verified)}`}
          />
          <Row label="Demandes en recherche d’un technicien" value={formatCount(now.requests_searching)} />
          <Row label="Dossiers techniciens à instruire" value={formatCount(now.dossiers_to_review)} />
        </dl>
        {now.dossiers_to_review > 0 ? (
          <Link href="/admin/techniciens" className="self-start font-medium text-primary underline underline-offset-4">
            Instruire les dossiers
          </Link>
        ) : null}
      </Panel>

      {empty ? (
        <div className="border-y border-border py-8">
          <h2 className="text-xl font-semibold">Aucune activité en {monthLabel(data.month)}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Aucune demande envoyée, aucun montant engagé ni avis ce mois-ci. Choisissez un autre mois avec les flèches.
          </p>
        </div>
      ) : null}

      <Panel id="requests-title" title="Demandes" description="Envoyées dans le mois, selon leur statut actuel.">
        <dl className="divide-y divide-border">
          <Row label="Demandes envoyées" value={formatCount(c.requests.submitted)} change={count((k) => k.requests.submitted)} />
          <Row label="Dont urgentes" value={formatCount(c.requests.urgent)} change={count((k) => k.requests.urgent)} />
          <Row label="En recherche d’un technicien" value={formatCount(c.requests.searching)} />
          <Row label="Technicien trouvé ou sur place" value={formatCount(c.requests.assigned)} />
          <Row label="Clôturées" value={formatCount(c.requests.completed)} change={count((k) => k.requests.completed)} />
          <Row label="Annulées" value={formatCount(c.requests.cancelled)} change={count((k) => k.requests.cancelled)} />
          <Row label="Sans technicien disponible" value={formatCount(c.requests.no_technician)} change={count((k) => k.requests.no_technician)} />
        </dl>
      </Panel>

      <Panel id="delays-title" title="Délais" description="Médianes des demandes envoyées dans le mois.">
        <dl className="divide-y divide-border">
          <Row label="Jusqu’à l’acceptation" detail="De l’envoi au premier technicien qui accepte" value={formatDuration(c.delays.acceptance_minutes)} change={before(formatDuration(p.delays.acceptance_minutes))} />
          <Row label="Jusqu’à l’arrivée" detail="De l’acceptation à l’arrivée validée, hors planifiées" value={formatDuration(c.delays.arrival_minutes)} change={before(formatDuration(p.delays.arrival_minutes))} />
          <Row label="Jusqu’à la clôture" detail="De l’envoi à la clôture, hors planifiées" value={formatDuration(c.delays.closure_minutes)} change={before(formatDuration(p.delays.closure_minutes))} />
        </dl>
      </Panel>

      <Panel id="amounts-title" title="Montants engagés" description="Dus ou acceptés dans le mois, pas encore encaissés.">
        <dl className="divide-y divide-border">
          <Row label="Total" value={formatCents(c.amounts.total_cents)} change={money((k) => k.amounts.total_cents)} />
          <Row
            label="Déplacements"
            detail={`${formatCount(c.amounts.travel_count)} arrivée${c.amounts.travel_count > 1 ? "s" : ""} validée${c.amounts.travel_count > 1 ? "s" : ""}`}
            value={formatCents(c.amounts.travel_amount_cents)}
            change={money((k) => k.amounts.travel_amount_cents)}
          />
          <Row label="Commission de la plateforme" detail="Sur les déplacements, taux provisoire" value={formatCents(c.amounts.commission_cents)} />
          <Row
            label="Réparations TTC"
            detail={`${formatCount(c.amounts.repairs_count)} devis accepté${c.amounts.repairs_count > 1 ? "s" : ""} ou planifié${c.amounts.repairs_count > 1 ? "s" : ""}`}
            value={formatCents(c.amounts.repairs_amount_cents)}
            change={money((k) => k.amounts.repairs_amount_cents)}
          />
          <Row
            label="Devis moyen"
            value={c.amounts.average_repair_cents === null ? "–" : formatCents(c.amounts.average_repair_cents)}
          />
        </dl>
      </Panel>

      <Panel id="quality-title" title="Qualité et réseau">
        <dl className="divide-y divide-border">
          <Row
            label="Devis acceptés"
            detail={decided ? `${formatCount(c.quality.quotes_accepted)} sur ${formatCount(decided)} devis tranchés` : "Aucun devis tranché"}
            value={formatRate(c.quality.quote_acceptance_rate)}
            change={before(formatRate(p.quality.quote_acceptance_rate))}
          />
          <Row
            label="Ponctualité"
            detail={`${formatCount(c.quality.reviews_count)} avis`}
            value={formatRating(c.quality.punctuality_average)}
            change={before(formatRating(p.quality.punctuality_average))}
          />
          <Row label="Efficacité et compétence" value={formatRating(c.quality.competence_average)} change={before(formatRating(p.quality.competence_average))} />
          <Row label="Techniciens actifs" detail="Au moins une demande acceptée" value={formatCount(c.quality.technicians_active)} change={count((k) => k.quality.technicians_active)} />
          <Row label="Dossiers techniciens envoyés" value={formatCount(c.quality.technician_signups)} change={count((k) => k.quality.technician_signups)} />
          <Row label="Nouveaux clients" detail="Organisations de restaurateurs créées" value={formatCount(c.quality.customer_signups)} change={count((k) => k.quality.customer_signups)} />
        </dl>
      </Panel>
    </div>
  );
}

async function Indicators({ searchParams }: { searchParams: SearchParams }) {
  const session = await requirePlatform(KPI_PERMISSION);
  const thisMonth = currentMonth();
  const asked = first((await searchParams).mois);
  const month = asked && MONTH_PATTERN.test(asked) && asked <= thisMonth ? asked : thisMonth;
  let data: PlatformKpis | null | undefined;
  try {
    data = await fetchPlatformKpis(session.accessToken, month);
  } catch {
    data = null;
  }
  return (
    <div className="flex flex-col gap-6">
      <MonthSwitch month={month} max={thisMonth} />
      {data ? (
        <Sections data={data} />
      ) : (
        <div role="alert" className="flex flex-col items-start gap-4 border-y border-border py-8">
          <p className="max-w-prose">Indicateurs indisponibles pour le moment. Réessayez dans un instant.</p>
          <Link href={`/admin/indicateurs?mois=${month}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
            Réessayer
          </Link>
        </div>
      )}
    </div>
  );
}

function IndicatorsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-11 w-64 animate-pulse rounded-full bg-muted" />
      {[0, 1, 2].map((i) => (
        <div key={i} className="h-56 animate-pulse rounded-xl bg-muted" />
      ))}
    </div>
  );
}

export default function IndicatorsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense fallback={<div aria-hidden="true" className="h-16 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission={KPI_PERMISSION}>
            <h1 className="text-3xl font-semibold tracking-tight">Indicateurs</h1>
            <p className="mt-2 max-w-prose text-muted-foreground">
              Toute la plateforme, mois par mois. Les montants sont engagés, pas encore encaissés.
            </p>
            <div className="mt-8">
              <Suspense fallback={<IndicatorsSkeleton />}>
                <Indicators searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
