import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, Paperclip } from "lucide-react";
import { cn } from "cn";

import { InterventionReport } from "@/components/intervention/intervention-report";
import { buttonVariants } from "@/components/ui/button-variants";
import { cardClass } from "@/components/ui/card-list";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import {
  CUSTOMER_QUOTE_STATUS,
  technicianName,
  type ServiceRequestDetail,
} from "@/lib/customer/request-detail";
import {
  fetchRequest,
  fetchRequestDiagnosis,
  fetchRequestIntervention,
  fetchRequestQuote,
  fetchStatusHistory,
} from "@/lib/customer/request-detail-server";
import { REQUEST_STATUS_LABEL, URGENCY_LABEL } from "@/lib/customer/requests";
import { LINE_KIND_LABEL, dateTimeFormat, formatCents, type Diagnosis, type Quote } from "@/lib/quote";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { Countdown } from "./countdown";
import { QuoteDecision } from "./quote-decision";
import { CancelRequest, DraftActions, PriceIncreaseDecision } from "./request-decisions";
import { slotText } from "./slot-text";
import { StartCode } from "./start-code";

// R03 : suivi d'une demande (docs/web/pages-restaurateur.md, F13, F14, F15), ouverte depuis la liste et les
// notifications. Les blocs suivent l'avancement donné par l'API : recherche, hausse des frais, technicien,
// rapport, devis, intervention (code de démarrage, compte rendu, photos, F16). Les décisions se confirment en ligne (ADR 0013) ; à l'échéance du devis, la page est relue.

export const metadata: Metadata = { title: "Demande" };

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const at = (iso: string) => dateTimeFormat.format(new Date(iso));

function Section({
  id,
  title,
  children,
  highlight,
}: {
  id: string;
  title: string;
  children: ReactNode;
  highlight?: boolean;
}) {
  return (
    <Panel id={id} title={title} tone={highlight ? "highlight" : "default"}>
      {children}
    </Panel>
  );
}

/** Ligne d'avancement sous le titre : ce qui se passe maintenant. */
function progress(request: ServiceRequestDetail): string | null {
  if (request.status === "SUBMITTED" && request.dispatch)
    return `Réponses attendues jusqu'à ${timeFormat.format(new Date(request.dispatch.round_ends_at))}`;
  if (request.status === "CANCELLED" && request.cancelled_at) return `Le ${at(request.cancelled_at)}`;
  return null;
}

function TechnicianBlock({ assignment }: { assignment: NonNullable<ServiceRequestDetail["assignment"]> }) {
  const step = assignment.arrived_at
    ? `Arrivé à ${timeFormat.format(new Date(assignment.arrived_at))}`
    : assignment.travel_started_at
      ? `En route depuis ${timeFormat.format(new Date(assignment.travel_started_at))}`
      : `Affecté le ${at(assignment.assigned_at)}`;
  return (
    <Section id="technician-title" title="Technicien">
      <div>
        <p className="font-medium">{technicianName(assignment.technician)}</p>
        <p className="text-sm text-muted-foreground">{step}</p>
      </div>
    </Section>
  );
}

function DiagnosisBlock({ diagnosis }: { diagnosis: Diagnosis }) {
  return (
    <Section id="diagnosis-title" title="Diagnostic">
      <div className="flex flex-col gap-1">
        <p className="font-medium">{diagnosis.cause_identified ? "Cause identifiée" : "Cause non identifiée"}</p>
        <p className="whitespace-pre-line">{diagnosis.findings}</p>
      </div>
    </Section>
  );
}

function QuoteBlock({ quote }: { quote: Quote }) {
  const { version } = quote;
  const money = (cents: number) => formatCents(cents, version.currency);
  const deadline =
    quote.status === "SUBMITTED"
      ? quote.decision_deadline
      : quote.status === "TO_SCHEDULE"
        ? quote.scheduling_deadline
        : null;
  return (
    <Section id="quote-title" title="Devis" highlight={quote.allowed_actions.some((action) => action !== "renew_start_code")}>
      <div>
        <p className="font-medium text-primary">
          {CUSTOMER_QUOTE_STATUS[quote.status]}
          {version.number > 1 ? ` · version ${version.number}` : ""}
        </p>
        {deadline ? (
          <p className="text-sm text-muted-foreground">
            Avant {quote.status === "SUBMITTED" ? timeFormat.format(new Date(deadline)) : at(deadline)} · reste{" "}
            <Countdown deadline={deadline} />
          </p>
        ) : null}
        {quote.chosen_slot ? <p className="mt-2 border-l-2 border-primary pl-3">{slotText(quote.chosen_slot)}</p> : null}
      </div>
      {quote.start_code ? (
        <StartCode
          quoteId={quote.id}
          code={quote.start_code.code}
          locked={quote.start_code.locked}
          canRenew={quote.allowed_actions.includes("renew_start_code")}
        />
      ) : null}
      <ul className="divide-y divide-border border-y border-border">
        {version.lines.map((line) => (
          <li key={line.position} className="flex items-start justify-between gap-4 py-3">
            <span className="min-w-0">
              <span className="block">{line.label}</span>
              <span className="block text-sm text-muted-foreground">
                {LINE_KIND_LABEL[line.kind]} · {String(line.quantity).replace(".", ",")} × {money(line.unit_price_cents)} HT
              </span>
            </span>
            <span className="shrink-0 tabular-nums">{money(line.total_cents)}</span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1 text-sm">
        {(
          [
            ["Total HT", version.subtotal_cents],
            ["TVA", version.vat_cents],
            ["Total TTC", version.total_cents],
            ["Déplacement", version.travel_fee_cents],
          ] as const
        ).map(([label, cents]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">{money(cents)}</dd>
          </div>
        ))}
        {version.immediate_available && (quote.allowed_actions.includes("accept") || quote.status === "ACCEPTED") ? (
          <div className="flex justify-between gap-4 border-t border-border pt-2 text-base font-semibold">
            <dt>Réparation immédiate</dt>
            <dd className="tabular-nums">{money(version.total_with_travel_fee_cents)}</dd>
          </div>
        ) : null}
      </dl>
      {version.note ? <p className="border-l-2 border-border pl-3 text-sm whitespace-pre-line">{version.note}</p> : null}
      <QuoteDecision quote={quote} />
      {quote.history.length > 0 ? (
        <details className="group border-t border-border pt-2">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md text-sm font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            Historique du devis
            <ChevronDown aria-hidden="true" className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <ol className="flex flex-col gap-1 text-sm">
            {quote.history.map((entry) => (
              <li key={entry.id}>
                <span className="text-muted-foreground">{at(entry.occurred_at)}</span> · {CUSTOMER_QUOTE_STATUS[entry.to_status]}
                {entry.reason ? ` : ${entry.reason}` : ""}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </Section>
  );
}

async function RequestView({ params }: { params: Promise<{ id: string }> }) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const { id } = await params;
  const token = session.accessToken;

  const [request, history] = await Promise.all([fetchRequest(token, id), fetchStatusHistory(token, id)]);
  if (request === null) return null; // session perdue : proxy.ts redirige à la prochaine navigation
  if (request === undefined) notFound();
  const withTechnician = request.assignment !== null;
  const started = request.status === "IN_PROGRESS" || request.status === "COMPLETED";
  const [diagnosis, quote, intervention] = withTechnician
    ? await Promise.all([
        fetchRequestDiagnosis(token, id),
        fetchRequestQuote(token, id),
        started ? fetchRequestIntervention(token, id) : undefined,
      ])
    : [undefined, undefined, undefined];

  const can = (action: string) => request.allowed_actions.includes(action);
  const currency = request.currency ?? "EUR";
  const urgency =
    request.urgency === "SCHEDULED" && request.scheduled_for
      ? `Planifiée le ${at(request.scheduled_for)}`
      : URGENCY_LABEL[request.urgency];
  const line = progress(request);
  const increase = request.price_increase;

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="pb-2">
        <h1 className="text-3xl font-bold tracking-tight text-balance">{request.equipment.display_name}</h1>
        <p className="text-sm text-muted-foreground">
          {request.establishment.name} · {urgency}
        </p>
        <StatusPill className="mt-3" tone={request.status === "COMPLETED" ? "done" : request.status === "NO_TECHNICIAN" ? "danger" : "neutral"}>
          {REQUEST_STATUS_LABEL[request.status] ?? request.status}
        </StatusPill>
        {line ? <p className="text-sm text-muted-foreground">{line}</p> : null}
        {request.status === "CANCELLED" && request.cancel_reason ? (
          <p className="mt-2 border-l-2 border-border pl-3 text-sm">{request.cancel_reason}</p>
        ) : null}
      </div>

      {increase?.status === "PROPOSED" && can("accept_price_increase") ? (
        <Section id="increase-title" title="Aucun technicien n'a répondu" highlight>
          <PriceIncreaseDecision
            requestId={request.id}
            currentFee={request.travel_fee_cents}
            newFee={increase.new_travel_fee_cents}
            currency={currency}
          />
        </Section>
      ) : null}

      {intervention ? (
        <Section id="intervention-title" title="Intervention">
          <InterventionReport
            intervention={intervention}
            photoHref={(photoId) =>
              `/bff/demandes/${encodeURIComponent(request.id)}/photos/${encodeURIComponent(photoId)}`
            }
          />
        </Section>
      ) : null}
      {request.assignment ? <TechnicianBlock assignment={request.assignment} /> : null}
      {diagnosis ? <DiagnosisBlock diagnosis={diagnosis} /> : null}
      {quote ? <QuoteBlock quote={quote} /> : null}

      <Section id="request-title" title="Demande">
        <p className="whitespace-pre-line">{request.description}</p>
        {request.attachments.length > 0 ? (
          <ul className="flex flex-col">
            {request.attachments.map((file) => (
              <li key={file.id}>
                <a
                  href={`/bff/demandes/${encodeURIComponent(request.id)}/pieces/${encodeURIComponent(file.id)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <Paperclip aria-hidden="true" className="size-4" />
                  {file.original_name}
                </a>
              </li>
            ))}
          </ul>
        ) : null}
        <dl className="flex flex-col gap-1 text-sm">
          {request.travel_fee_cents !== null ? (
            <div className="flex justify-between gap-4">
              <dt className="text-muted-foreground">Déplacement</dt>
              <dd className="tabular-nums">{formatCents(request.travel_fee_cents, currency)}</dd>
            </div>
          ) : null}
          <div className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{request.submitted_at ? "Envoyée" : "Créée"}</dt>
            <dd>
              {at(request.submitted_at ?? request.created_at)} · {request.created_by.first_name}
            </dd>
          </div>
        </dl>
        {can("update") ? (
          <Link
            href={`/demandes/nouvelle?brouillon=${encodeURIComponent(request.id)}`}
            className={buttonVariants({ variant: "outline", size: "touch", className: "self-start" })}
          >
            Modifier
          </Link>
        ) : null}
        <DraftActions requestId={request.id} canSubmit={can("submit")} canAddPhoto={can("add_attachment")} />
      </Section>

      {can("cancel") ? <CancelRequest requestId={request.id} /> : null}

      {history && history.length > 0 ? (
        <details className={cn(cardClass, "group py-2 sm:py-2")}>
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-2 rounded-md font-heading text-lg font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
            Historique
            <ChevronDown aria-hidden="true" className="size-5 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
          </summary>
          <ol className="flex flex-col gap-1 pb-3 text-sm">
            {history.map((entry) => (
              <li key={entry.id}>
                <span className="text-muted-foreground">{at(entry.occurred_at)}</span> ·{" "}
                {REQUEST_STATUS_LABEL[entry.to_status] ?? entry.to_status}
                {entry.reason ? ` : ${entry.reason}` : ""}
              </li>
            ))}
          </ol>
        </details>
      ) : null}
    </div>
  );
}

function RequestSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-8 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="h-5 w-1/2 animate-pulse rounded-md bg-muted" />
      <div className="h-32 animate-pulse rounded-md bg-muted" />
      <div className="h-24 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function RequestPage({ params }: PageProps<"/demandes/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/demandes"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Demandes
        </Link>
        <div className="mt-4">
          <Suspense fallback={<RequestSkeleton />}>
            <RequestView params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
