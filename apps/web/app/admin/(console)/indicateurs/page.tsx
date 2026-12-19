import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";

import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight, Minus } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import {
  formatChange,
  formatCount,
  formatDuration,
  formatRate,
  formatRating,
  KPI_PERMISSION,
  type PlatformKpis,
} from "@/lib/admin/kpis";
import { fetchPlatformKpis } from "@/lib/admin/kpis-server";
import { currentMonth, MONTH_PATTERN, monthLabel, shiftMonth } from "@/lib/finances/types";
import { formatCents } from "@/lib/quote";

// A04 : indicateurs de la plateforme (F29, docs/web/pages-admin.md), avec `admin:analytics.read`. Mois choisi dans
// l'adresse (`?mois=AAAA-MM`), comparé au mois précédent ; « En ce moment » ne dépend pas du mois. Tout est calculé
// par l'API ; les montants sont engagés, pas encore encaissés (le paiement, F17, n'existe pas).
// Présentation en tableau de bord : tuiles chiffrées, barres « ce mois / mois précédent », jauges. Les barres sont
// décoratives (aria-hidden) : chaque valeur est aussi écrite en texte, à côté.

export const metadata: Metadata = { title: "Indicateurs" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const shortMonthFormat = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });
/** « nov. » */
function shortMonth(month: string): string {
  const [year, m] = month.split("-").map(Number);
  return shortMonthFormat.format(new Date(Date.UTC(year, m - 1, 1)));
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
/** Largeur d'une barre en pourcentage de la plus grande valeur du bloc (une barre non nulle reste visible). */
const width = (value: number, max: number) => (max > 0 && value > 0 ? `${Math.max((value / max) * 100, 2)}%` : "0%");
const plural = (n: number) => (n > 1 ? "s" : "");

/* ------------------------------------------------------------------------------------------------------------ */
/*                                                Briques                                                       */
/* ------------------------------------------------------------------------------------------------------------ */

/** Sens de l'évolution : flèche dans une pastille neutre (pas de vert ni de rouge, une hausse n'est pas toujours bonne). */
function Trend({ current, previous, label }: { current: number | null; previous: number | null; label?: string }) {
  if (current === null || previous === null) return null;
  const up = current > previous;
  const same = current === previous;
  const Icon = same ? Minus : up ? ArrowUpRight : ArrowDownRight;
  return (
    <span className="inline-flex h-6 items-center gap-1 rounded-full bg-muted px-2 text-sm font-medium tabular-nums">
      <Icon aria-hidden="true" className="size-3.5" />
      {same ? "stable" : (label ?? (up ? "en hausse" : "en baisse"))}
    </span>
  );
}

/** Tuile chiffrée : libellé, grande valeur, évolution et valeur du mois précédent. */
function StatTile({
  label,
  value,
  trend,
  before,
  children,
}: {
  label: string;
  value: string;
  trend?: ReactNode;
  before?: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-card p-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="flex flex-col gap-2">
        <span className="font-heading text-2xl font-bold tracking-tight tabular-nums sm:text-3xl">{value}</span>
        {trend || before ? (
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground tabular-nums">
            {trend}
            {before ? <span>{before}</span> : null}
          </span>
        ) : null}
        {children}
      </dd>
    </div>
  );
}

/** Bloc du tableau de bord : section nette, titre et précision, contenu. */
function Block({ id, title, description, legend, children }: {
  id: string;
  title: string;
  description?: string;
  legend?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex min-w-0 flex-col gap-4 rounded-xl border border-border bg-card p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h3 id={id} className="text-lg font-semibold tracking-tight">{title}</h3>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {legend}
      </div>
      {children}
    </section>
  );
}

/** Légende des barres comparées : ce mois en encre, le mois précédent en gris. */
function CompareLegend({ current, previous }: { current: string; previous: string }) {
  return (
    <p className="flex items-center gap-3 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden="true" className="size-2.5 rounded-full bg-foreground" />
        {current}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span aria-hidden="true" className="size-2.5 rounded-full bg-muted-foreground/40" />
        {previous}
      </span>
    </p>
  );
}

type CompareItem = {
  label: string;
  detail?: string;
  current: number | null;
  previous: number | null;
  format: (value: number | null) => string;
};

/** Barres horizontales appariées : ce mois au-dessus, le mois précédent en dessous, sur une même échelle. */
function CompareBars({
  items,
  previousName,
  scale = "shared",
}: {
  items: CompareItem[];
  previousName: string;
  /** `shared` : une échelle pour tout le bloc ; `item` : chaque paire a la sienne (valeurs d'ordres très différents). */
  scale?: "shared" | "item";
}) {
  const shared = Math.max(0, ...items.flatMap((i) => [i.current ?? 0, i.previous ?? 0]));
  const maxOf = (i: CompareItem) => (scale === "item" ? Math.max(i.current ?? 0, i.previous ?? 0) : shared);
  return (
    <dl className="flex flex-col gap-5">
      {items.map((item) => (
        <div key={item.label} className="flex flex-col gap-2">
          <div className="flex items-start justify-between gap-4">
            <dt className="min-w-0 flex-1">
              <span className="block">{item.label}</span>
              {item.detail ? <span className="block text-sm text-muted-foreground">{item.detail}</span> : null}
            </dt>
            <dd className="shrink-0 text-right tabular-nums">
              <span className="block font-medium">{item.format(item.current)}</span>
              <span className="block text-sm text-muted-foreground">
                {previousName} : {item.format(item.previous)}
              </span>
            </dd>
          </div>
          <div aria-hidden="true" className="flex flex-col gap-0.5">
            <span className="h-2 rounded-full bg-foreground" style={{ width: width(item.current ?? 0, maxOf(item)) }} />
            <span className="h-2 rounded-full bg-muted-foreground/40" style={{ width: width(item.previous ?? 0, maxOf(item)) }} />
          </div>
        </div>
      ))}
    </dl>
  );
}

/** Jauge : valeur sur un maximum connu (taux sur 100 %, note sur 5), avec un repère pour le mois précédent. */
function Meter({ label, detail, value, previous, max, text, previousText }: {
  label: string;
  detail?: string;
  value: number | null;
  previous: number | null;
  max: number;
  text: string;
  previousText: string;
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-4">
        <dt className="min-w-0 flex-1">
          <span className="block">{label}</span>
          {detail ? <span className="block text-sm text-muted-foreground">{detail}</span> : null}
        </dt>
        <dd className="shrink-0 text-right tabular-nums">
          <span className="block font-medium">{text}</span>
          <span className="block text-sm text-muted-foreground">{previousText}</span>
        </dd>
      </div>
      <div aria-hidden="true" className="relative h-2 rounded-full bg-muted">
        <span
          className="absolute inset-y-0 left-0 rounded-full bg-foreground"
          style={{ width: value === null ? "0%" : `${Math.min((value / max) * 100, 100)}%` }}
        />
        {previous !== null ? (
          <span
            className="absolute -inset-y-1 w-0.5 rounded-full bg-muted-foreground"
            style={{ left: `${Math.min((previous / max) * 100, 100)}%` }}
          />
        ) : null}
      </div>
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

/* ------------------------------------------------------------------------------------------------------------ */
/*                                              Tableau de bord                                                 */
/* ------------------------------------------------------------------------------------------------------------ */

function Dashboard({ data }: { data: PlatformKpis }) {
  const { current: c, previous: p, now } = data;
  const currentName = shortMonth(data.month);
  const previousName = shortMonth(data.previous_month);
  const before = (value: string) => `${previousName} : ${value}`;
  const decided = c.quality.quotes_accepted + c.quality.quotes_declined;
  const empty = c.requests.submitted === 0 && c.amounts.total_cents === 0 && c.quality.reviews_count === 0;
  const onlineShare = now.technicians_verified > 0 ? now.technicians_online / now.technicians_verified : 0;

  // Répartition des demandes du mois par statut actuel (une seule série : une seule couleur)
  const statuses = [
    { label: "En recherche d’un technicien", value: c.requests.searching },
    { label: "Technicien trouvé ou sur place", value: c.requests.assigned },
    { label: "Clôturées", value: c.requests.completed },
    { label: "Annulées", value: c.requests.cancelled },
    { label: "Sans technicien disponible", value: c.requests.no_technician },
  ];
  const statusMax = Math.max(0, ...statuses.map((s) => s.value));
  const share = (n: number) => (c.requests.submitted > 0 ? `${Math.round((n / c.requests.submitted) * 100)} %` : "–");

  const money = (cents: number | null) => (cents === null ? "–" : formatCents(cents));
  const network = [
    { label: "Techniciens actifs", detail: "Au moins une demande acceptée", value: c.quality.technicians_active, previous: p.quality.technicians_active },
    { label: "Dossiers techniciens envoyés", value: c.quality.technician_signups, previous: p.quality.technician_signups },
    { label: "Nouveaux clients", detail: "Organisations de restaurateurs", value: c.quality.customer_signups, previous: p.quality.customer_signups },
  ];

  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="now-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="now-title" className="text-xl font-semibold tracking-tight">En ce moment</h2>
          <p className="text-sm text-muted-foreground">Indépendant du mois choisi</p>
        </div>
        <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <StatTile label="Techniciens en ligne" value={`${formatCount(now.technicians_online)} sur ${formatCount(now.technicians_verified)}`}>
            <span aria-hidden="true" className="block h-2 rounded-full bg-muted">
              <span className="block h-2 rounded-full bg-brand" style={{ width: `${Math.round(onlineShare * 100)}%` }} />
            </span>
            <span className="text-sm text-muted-foreground">Selon leurs horaires ou le bouton « en ligne »</span>
          </StatTile>
          <StatTile label="Demandes en recherche d’un technicien" value={formatCount(now.requests_searching)} />
          <StatTile label="Dossiers techniciens à instruire" value={formatCount(now.dossiers_to_review)}>
            {now.dossiers_to_review > 0 ? (
              <Link href="/admin/techniciens" className="self-start font-medium text-primary underline underline-offset-4">
                Instruire les dossiers
              </Link>
            ) : null}
          </StatTile>
        </dl>
      </section>

      <section aria-labelledby="month-title" className="flex flex-col gap-3">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <h2 id="month-title" className="text-xl font-semibold tracking-tight first-letter:uppercase">
            {monthLabel(data.month)}
          </h2>
          <p className="text-sm text-muted-foreground">Comparé à {monthLabel(data.previous_month)}</p>
        </div>

        {empty ? (
          <div className="rounded-xl bg-muted p-4 sm:p-6">
            <p className="font-medium">Aucune activité ce mois-ci</p>
            <p className="mt-1 max-w-prose text-sm text-muted-foreground">
              Aucune demande envoyée, aucun montant engagé ni avis. Choisissez un autre mois avec les flèches.
            </p>
          </div>
        ) : null}

        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatTile
            label="Demandes envoyées"
            value={formatCount(c.requests.submitted)}
            trend={<Trend current={c.requests.submitted} previous={p.requests.submitted} label={formatChange(c.requests.submitted, p.requests.submitted)} />}
            before={before(formatCount(p.requests.submitted))}
          />
          <StatTile
            label="Montants engagés"
            value={formatCents(c.amounts.total_cents)}
            trend={<Trend current={c.amounts.total_cents} previous={p.amounts.total_cents} label={formatChange(c.amounts.total_cents, p.amounts.total_cents, true)} />}
            before={before(formatCents(p.amounts.total_cents))}
          />
          <StatTile
            label="Délai d’acceptation"
            value={formatDuration(c.delays.acceptance_minutes)}
            trend={<Trend current={c.delays.acceptance_minutes} previous={p.delays.acceptance_minutes} />}
            before={before(formatDuration(p.delays.acceptance_minutes))}
          />
          <StatTile
            label="Devis acceptés"
            value={formatRate(c.quality.quote_acceptance_rate)}
            trend={<Trend current={c.quality.quote_acceptance_rate} previous={p.quality.quote_acceptance_rate} />}
            before={before(formatRate(p.quality.quote_acceptance_rate))}
          />
        </dl>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Block id="requests-title" title="Demandes" description="Envoyées dans le mois, selon leur statut actuel.">
          <dl className="flex flex-col gap-4">
            {statuses.map((s) => (
              <div key={s.label} className="flex flex-col gap-2">
                <div className="flex items-baseline justify-between gap-4">
                  <dt className="min-w-0 flex-1">{s.label}</dt>
                  <dd className="shrink-0 tabular-nums">
                    <span className="font-medium">{formatCount(s.value)}</span>
                    <span className="text-sm text-muted-foreground"> · {share(s.value)}</span>
                  </dd>
                </div>
                <span aria-hidden="true" className="block h-2 rounded-full bg-muted">
                  <span className="block h-2 rounded-full bg-foreground" style={{ width: width(s.value, statusMax) }} />
                </span>
              </div>
            ))}
          </dl>
          <p className="border-t border-border pt-4 text-sm text-muted-foreground tabular-nums">
            Dont urgentes : <span className="font-medium text-foreground">{formatCount(c.requests.urgent)}</span> ({previousName} :{" "}
            {formatCount(p.requests.urgent)})
          </p>
        </Block>

        <Block
          id="amounts-title"
          title="Montants engagés"
          description="Dus ou acceptés dans le mois, pas encore encaissés."
          legend={<CompareLegend current={currentName} previous={previousName} />}
        >
          <CompareBars
            previousName={previousName}
            items={[
              {
                label: "Déplacements",
                detail: `${formatCount(c.amounts.travel_count)} arrivée${plural(c.amounts.travel_count)} validée${plural(c.amounts.travel_count)}`,
                current: c.amounts.travel_amount_cents,
                previous: p.amounts.travel_amount_cents,
                format: money,
              },
              {
                label: "Réparations TTC",
                detail: `${formatCount(c.amounts.repairs_count)} devis accepté${plural(c.amounts.repairs_count)} ou planifié${plural(c.amounts.repairs_count)}`,
                current: c.amounts.repairs_amount_cents,
                previous: p.amounts.repairs_amount_cents,
                format: money,
              },
            ]}
          />
          <dl className="grid grid-cols-2 gap-4 border-t border-border pt-4">
            <div>
              <dt className="text-sm text-muted-foreground">Commission de la plateforme</dt>
              <dd className="font-medium tabular-nums">{formatCents(c.amounts.commission_cents)}</dd>
            </div>
            <div>
              <dt className="text-sm text-muted-foreground">Devis moyen</dt>
              <dd className="font-medium tabular-nums">{money(c.amounts.average_repair_cents)}</dd>
            </div>
          </dl>
        </Block>

        <Block
          id="delays-title"
          title="Délais"
          description="Médianes des demandes envoyées dans le mois, chaque délai sur sa propre échelle."
          legend={<CompareLegend current={currentName} previous={previousName} />}
        >
          <CompareBars
            previousName={previousName}
            scale="item"
            items={[
              { label: "Jusqu’à l’acceptation", detail: "De l’envoi au premier technicien qui accepte", current: c.delays.acceptance_minutes, previous: p.delays.acceptance_minutes, format: formatDuration },
              { label: "Jusqu’à l’arrivée", detail: "De l’acceptation à l’arrivée validée, hors planifiées", current: c.delays.arrival_minutes, previous: p.delays.arrival_minutes, format: formatDuration },
              { label: "Jusqu’à la clôture", detail: "De l’envoi à la clôture, hors planifiées", current: c.delays.closure_minutes, previous: p.delays.closure_minutes, format: formatDuration },
            ]}
          />
        </Block>

        <Block id="quality-title" title="Qualité et réseau" description={`Le trait gris marque ${previousName}`}>
          <dl className="flex flex-col gap-5">
            <Meter
              label="Devis acceptés"
              detail={decided ? `${formatCount(c.quality.quotes_accepted)} sur ${formatCount(decided)} devis tranchés` : "Aucun devis tranché"}
              value={c.quality.quote_acceptance_rate}
              previous={p.quality.quote_acceptance_rate}
              max={1}
              text={formatRate(c.quality.quote_acceptance_rate)}
              previousText={before(formatRate(p.quality.quote_acceptance_rate))}
            />
            <Meter
              label="Ponctualité"
              detail={`${formatCount(c.quality.reviews_count)} avis`}
              value={c.quality.punctuality_average}
              previous={p.quality.punctuality_average}
              max={5}
              text={formatRating(c.quality.punctuality_average)}
              previousText={before(formatRating(p.quality.punctuality_average))}
            />
            <Meter
              label="Efficacité et compétence"
              value={c.quality.competence_average}
              previous={p.quality.competence_average}
              max={5}
              text={formatRating(c.quality.competence_average)}
              previousText={before(formatRating(p.quality.competence_average))}
            />
          </dl>
          <dl className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-3">
            {network.map((n) => (
              <div key={n.label} className="flex flex-col justify-between gap-1">
                <dt className="text-sm text-muted-foreground">{n.label}</dt>
                <dd className="flex flex-wrap items-center gap-2">
                  <span className="font-heading text-2xl font-bold tabular-nums">{formatCount(n.value)}</span>
                  <Trend current={n.value} previous={n.previous} label={formatChange(n.value, n.previous)} />
                </dd>
              </div>
            ))}
          </dl>
        </Block>
      </div>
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
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Heading />
        <MonthSwitch month={month} max={thisMonth} />
      </div>
      <div className="mt-8">
        {data ? (
          <Dashboard data={data} />
        ) : (
          <div role="alert" className="flex flex-col items-start gap-4 rounded-xl bg-muted p-4 sm:p-6">
            <p className="max-w-prose">Indicateurs indisponibles pour le moment. Réessayez dans un instant.</p>
            <Link href={`/admin/indicateurs?mois=${month}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Réessayer
            </Link>
          </div>
        )}
      </div>
    </>
  );
}

function Heading() {
  return (
    <div className="flex flex-col gap-2">
      <h1 className="text-3xl font-semibold tracking-tight">Indicateurs</h1>
      <p className="max-w-prose text-muted-foreground">
        Toute la plateforme, mois par mois. Les montants sont engagés, pas encore encaissés.
      </p>
    </div>
  );
}

function IndicatorsSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <Heading />
        <div className="h-11 w-64 animate-pulse rounded-full bg-muted" />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-28 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-32 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-72 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
    </div>
  );
}

export default function IndicatorsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-8 sm:pt-12">
      <div className="mx-auto w-full max-w-6xl">
        <Suspense fallback={<div aria-hidden="true" className="h-16 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission={KPI_PERMISSION}>
            <Suspense fallback={<IndicatorsSkeleton />}>
              <Indicators searchParams={searchParams} />
            </Suspense>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
