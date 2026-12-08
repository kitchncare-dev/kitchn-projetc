import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft, Paperclip, Phone } from "lucide-react";

import { InterventionReport } from "@/components/intervention/intervention-report";
import { EquipmentFacts } from "@/components/technician/equipment-facts";
import type { Intervention } from "@/lib/intervention";
import { getTechnicianContext } from "@/lib/technician/context";
import { missionStep } from "@/lib/technician/mission-step";
import {
  LINE_KIND_LABEL,
  QUOTE_STATUS_LABEL,
  dateTimeFormat,
  equipmentName,
  formatCents,
  urgencyText,
  type Quote,
} from "@/lib/technician/offers";
import { fetchAssignment, fetchDiagnosis, fetchIntervention, fetchQuote } from "@/lib/technician/offers-server";

import { DiagnosisForm } from "./diagnosis-form";
import { CloseWithReport, InterventionWork, StartIntervention } from "./intervention-work";
import { QuoteForm } from "./quote-form";
import { TravelTracker } from "./travel-tracker";

// T13 : mission en cours (F14, F15, F16) : lieu et contact, panne, trajet et arrivée, rapport rapide, devis,
// intervention (démarrage, photos, compte rendu, fin) ou clôture avec le seul rapport. Une fois la mission
// terminée, l'API ne donne plus la demande : seul le compte rendu reste lisible.

export const metadata: Metadata = { title: "Mission" };

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

function slotText(slot: { starts_at: string; ends_at: string }) {
  return `${dateTimeFormat.format(new Date(slot.starts_at))} à ${timeFormat.format(new Date(slot.ends_at))}`;
}

function QuoteSummary({ quote }: { quote: Quote }) {
  const { version } = quote;
  const deadline =
    quote.status === "SUBMITTED"
      ? `Choix du client attendu avant ${timeFormat.format(new Date(quote.decision_deadline))}`
      : quote.status === "TO_SCHEDULE" && quote.scheduling_deadline
        ? `Créneau à choisir avant le ${dateTimeFormat.format(new Date(quote.scheduling_deadline))}`
        : null;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-medium">
          {QUOTE_STATUS_LABEL[quote.status]}
          {version.number > 1 ? ` · version ${version.number}` : ""}
        </p>
        {deadline ? <p className="text-sm text-muted-foreground">{deadline}</p> : null}
        {quote.chosen_slot ? (
          <p className="mt-2 border-l-2 border-primary pl-3">Intervention prévue le {slotText(quote.chosen_slot)}</p>
        ) : null}
      </div>
      <ul className="divide-y divide-border border-y border-border">
        {version.lines.map((line) => (
          <li key={line.position} className="flex items-start justify-between gap-4 py-3">
            <span className="min-w-0">
              <span className="block">{line.label}</span>
              <span className="block text-sm text-muted-foreground">
                {LINE_KIND_LABEL[line.kind]} · {String(line.quantity).replace(".", ",")} ×{" "}
                {formatCents(line.unit_price_cents, version.currency)} HT
              </span>
            </span>
            <span className="shrink-0 tabular-nums">{formatCents(line.total_cents, version.currency)}</span>
          </li>
        ))}
      </ul>
      <dl className="flex flex-col gap-1 text-sm">
        {[
          ["Total HT", version.subtotal_cents],
          ["TVA", version.vat_cents],
          ["Total TTC", version.total_cents],
          ["Frais de déplacement", version.travel_fee_cents],
        ].map(([label, cents]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">{formatCents(Number(cents), version.currency)}</dd>
          </div>
        ))}
        <div className="flex justify-between gap-4 border-t border-border pt-2 text-base font-semibold">
          <dt>Total avec déplacement</dt>
          <dd className="tabular-nums">{formatCents(version.total_with_travel_fee_cents, version.currency)}</dd>
        </div>
      </dl>
      {version.slots.length > 0 && !quote.chosen_slot ? (
        <div>
          <p className="text-sm font-medium">Créneaux proposés</p>
          <ul className="mt-1 text-sm text-muted-foreground">
            {version.slots.map((slot) => (
              <li key={slot.id}>{slotText(slot)}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

async function Mission({ params }: { params: Promise<{ id: string }> }) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const { id } = await params;
  const token = context.session.accessToken;
  const assignment = await fetchAssignment(token, id);
  if (assignment === null) return null;
  if (assignment === undefined) {
    // Mission terminée : la demande n'est plus lisible, le compte rendu l'est encore.
    const done = await fetchIntervention(token, id);
    if (!done) notFound();
    return <CompletedMission assignmentId={id} intervention={done} />;
  }
  const request = assignment.service_request;
  const onSite = request.status === "IN_PROGRESS" || assignment.arrival.status === "CONFIRMED";
  const [diagnosis, quote, intervention] = onSite
    ? await Promise.all([fetchDiagnosis(token, id), fetchQuote(token, id), fetchIntervention(token, id)])
    : [undefined, undefined, undefined];
  const started = intervention ?? undefined;
  const startable = !started && (quote?.status === "ACCEPTED" || quote?.status === "SCHEDULED");
  const closable =
    Boolean(diagnosis) && !started && (!quote || quote.status === "REFUSED" || quote.status === "EXPIRED");
  const interventionSection = started ? (
    <section aria-labelledby="intervention-title" className="flex flex-col gap-3">
      <h2 id="intervention-title" className="text-xl font-semibold">
        Intervention
      </h2>
      {started.status === "STARTED" ? (
        <>
          <p className="text-sm text-muted-foreground">
            Démarrée le {dateTimeFormat.format(new Date(started.started_at))}
          </p>
          <InterventionWork
            assignmentId={assignment.id}
            intervention={started}
            quoteParts={(quote?.version.lines ?? [])
              .filter((line) => line.kind === "PART")
              .map(({ label, quantity }) => ({ label, quantity }))}
          />
        </>
      ) : (
        <InterventionReport intervention={started} photoHref={photoHref(assignment.id)} />
      )}
    </section>
  ) : null;
  const { place } = request;
  const step = missionStep(assignment);

  return (
    <div className="flex flex-col gap-10">
      <div>
        <p className="text-xl font-semibold">{equipmentName(request.equipment)}</p>
        <p className="text-sm text-muted-foreground">
          {urgencyText(request.urgency, request.scheduled_for)} · déplacement {formatCents(request.travel_fee_cents, request.currency)}
        </p>
        <p className="mt-2 text-sm font-medium text-primary">{started ? "Intervention en cours" : step.label}</p>
      </div>

      {interventionSection}

      <section aria-labelledby="place-title" className="flex flex-col gap-3">
        <h2 id="place-title" className="text-xl font-semibold">
          Lieu et contact
        </h2>
        <address className="not-italic">
          {place.name ? <span className="block font-medium">{place.name}</span> : null}
          {place.address_line1 ? <span className="block">{place.address_line1}</span> : null}
          {place.address_line2 ? <span className="block">{place.address_line2}</span> : null}
          <span className="block">
            {place.postal_code} {place.city}
          </span>
        </address>
        {place.access_instructions ? (
          <p className="border-l-2 border-border pl-3 text-sm">
            <span className="font-medium">Accès : </span>
            {place.access_instructions}
          </p>
        ) : null}
        {place.contact_phone ? (
          <a
            href={`tel:${place.contact_phone.replace(/[^\d+]/g, "")}`}
            className="inline-flex min-h-11 items-center gap-2 self-start rounded-md border border-input px-4 font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Phone aria-hidden="true" className="size-4" />
            Appeler {place.contact_name ?? "le contact"}
          </a>
        ) : null}
      </section>

      <section aria-labelledby="travel-title" className="flex flex-col gap-3">
        <h2 id="travel-title" className="text-xl font-semibold">
          Trajet et arrivée
        </h2>
        <TravelTracker
          assignmentId={assignment.id}
          initialArrival={assignment.arrival}
          initialTravelStartedAt={assignment.travel_started_at}
          canStart={assignment.allowed_actions.includes("start_travel")}
          canSend={assignment.allowed_actions.includes("send_position")}
        />
      </section>

      <section aria-labelledby="problem-title" className="flex flex-col gap-3">
        <h2 id="problem-title" className="text-xl font-semibold">
          Panne
        </h2>
        <p className="whitespace-pre-line">{request.description}</p>
        {request.attachments.length > 0 ? (
          <ul className="flex flex-col">
            {request.attachments.map((file) => (
              <li key={file.id}>
                <a
                  href={`/bff/technicien/missions/${encodeURIComponent(assignment.id)}/pieces/${encodeURIComponent(file.id)}`}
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
        {onSite ? (
          // Sur place, la fiche se replie : le rapport et le devis passent devant.
          <details className="group">
            <summary className="flex min-h-11 cursor-pointer items-center rounded-md font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none">
              Fiche de l&apos;équipement
            </summary>
            <div className="mt-2">
              <EquipmentFacts equipment={request.equipment} />
            </div>
          </details>
        ) : (
          <EquipmentFacts equipment={request.equipment} />
        )}
      </section>

      {onSite ? (
        <section aria-labelledby="diagnosis-title" className="flex flex-col gap-3">
          <h2 id="diagnosis-title" className="text-xl font-semibold">
            Rapport rapide
          </h2>
          {diagnosis ? (
            <div className="flex flex-col gap-1">
              <p className="font-medium">{diagnosis.cause_identified ? "Cause identifiée" : "Cause pas encore identifiée"}</p>
              <p className="whitespace-pre-line">{diagnosis.findings}</p>
              <p className="text-sm text-muted-foreground">Envoyé le {dateTimeFormat.format(new Date(diagnosis.created_at))}</p>
            </div>
          ) : (
            <DiagnosisForm assignmentId={assignment.id} />
          )}
        </section>
      ) : null}

      {onSite && diagnosis ? (
        <section aria-labelledby="quote-title" className="flex flex-col gap-3">
          <h2 id="quote-title" className="text-xl font-semibold">
            Devis
          </h2>
          {quote ? <QuoteSummary quote={quote} /> : null}
          {!quote ? (
            <QuoteForm assignmentId={assignment.id} revise={false} />
          ) : quote.allowed_actions.includes("revise") ? (
            <div className="mt-4 flex flex-col gap-3 border-t border-border pt-6">
              <h3 className="font-semibold">Nouvelle version</h3>
              <p className="text-sm text-muted-foreground">
                Le client a rouvert le devis : proposez de nouveaux créneaux, et ajustez les lignes si besoin.
              </p>
              <QuoteForm
                assignmentId={assignment.id}
                revise
                initialLines={quote.version.lines.map(({ kind, label, quantity, unit_price_cents, vat_rate_bp }) => ({
                  kind,
                  label,
                  quantity,
                  unit_price_cents,
                  vat_rate_bp,
                }))}
              />
            </div>
          ) : null}
        </section>
      ) : null}

      {startable && quote ? (
        <section aria-labelledby="start-title" className="flex flex-col gap-3">
          <h2 id="start-title" className="text-xl font-semibold">
            Intervention
          </h2>
          <p className="text-sm text-muted-foreground">
            {quote.status === "SCHEDULED" ? "Au créneau prévu, avec le code du client." : "Le client a accepté la réparation immédiate."}
          </p>
          <StartIntervention assignmentId={assignment.id} needsCode={quote.status === "SCHEDULED"} />
        </section>
      ) : null}

      {closable ? (
        <section aria-labelledby="close-title" className="flex flex-col gap-3">
          <h2 id="close-title" className="text-xl font-semibold">
            Clôture
          </h2>
          <p className="text-sm text-muted-foreground">
            {quote ? "Le devis n'a pas abouti." : "Pas de réparation à proposer ?"} Clôturez avec votre rapport.
          </p>
          <CloseWithReport assignmentId={assignment.id} />
        </section>
      ) : null}
    </div>
  );
}

const photoHref = (assignmentId: string) => (photoId: string) =>
  `/bff/technicien/missions/${encodeURIComponent(assignmentId)}/photos/${encodeURIComponent(photoId)}`;

/** Mission terminée : compte rendu en lecture seule. */
function CompletedMission({ assignmentId, intervention }: { assignmentId: string; intervention: Intervention }) {
  return (
    <section aria-labelledby="intervention-title" className="flex flex-col gap-3">
      <h2 id="intervention-title" className="text-xl font-semibold">
        Compte rendu
      </h2>
      <InterventionReport intervention={intervention} photoHref={photoHref(assignmentId)} />
    </section>
  );
}

function MissionSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-8 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="h-32 animate-pulse rounded-md bg-muted" />
      <div className="h-24 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function MissionPage({ params }: PageProps<"/technicien/affectations/[id]">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <Link
          href="/technicien/affectations"
          className="-ml-2 inline-flex min-h-11 items-center gap-1 rounded-md px-2 text-sm font-medium text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <ChevronLeft aria-hidden="true" className="size-4" />
          Missions
        </Link>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight">Mission</h1>
        <div className="mt-6">
          <Suspense fallback={<MissionSkeleton />}>
            <Mission params={params} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
