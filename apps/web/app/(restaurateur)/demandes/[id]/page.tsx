import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, FileText, ReceiptText, UserRound, Wrench } from "lucide-react";

import { InterventionReport } from "@/components/intervention/intervention-report";
import { MediaGallery } from "@/components/media/media-gallery";
import { ConversationUnavailable } from "@/components/messages/conversation";
import { ConversationSheet } from "@/components/messages/conversation-sheet";
import { SearchProgress } from "@/components/customer/search-progress";
import { SearchRadar } from "@/components/customer/search-radar";
import { Avatar } from "@/components/ui/avatar";
import { buttonVariants } from "@/components/ui/button-variants";
import { Panel } from "@/components/ui/panel";
import { Sheet } from "@/components/ui/sheet";
import {
  CUSTOMER_QUOTE_STATUS,
  technicianName,
  type ServiceRequestDetail,
} from "@/lib/customer/request-detail";
import {
  fetchRequest,
  fetchRequestDiagnosis,
  fetchRequestIntervention,
  fetchFinalPrice,
  fetchReview,
  fetchRequestQuote,
  fetchRequestStartCode,
  fetchStatusHistory,
  fetchTechnicianCard,
} from "@/lib/customer/request-detail-server";
import { sendRequestMessage } from "@/lib/customer/message-actions";
import { requestTimeline } from "@/lib/customer/request-timeline";
import { URGENCY_LABEL } from "@/lib/customer/requests";
import { storedMediaItem } from "@/lib/media";
import { cn } from "@/lib/utils";
import { fetchConversation, requestMessagesPath } from "@/lib/messages/server";
import { LINE_KIND_LABEL, awaitsTechnician, dateTimeFormat, formatCents, type Diagnosis, type Quote } from "@/lib/quote";
import { PreloadedPage } from "@/lib/offline/preload";
import { keepAhead, readAhead, type PageSearch } from "@/lib/offline/preload-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { Countdown } from "./countdown";
import { QuoteDecision } from "./quote-decision";
import { estimateTravelFee } from "@/lib/customer/new-request-actions";
import { CancelRequest, DeleteRequest, DraftActions, PriceIncreaseDecision, RelaunchRequest } from "./request-decisions";
import { RequestReview } from "./request-review";
import { RequestTimeline } from "./request-timeline";
import { SearchWatch } from "./search-radar";
import { slotText } from "./slot-text";
import { StartCode } from "./start-code";
import { TechnicianSheet } from "./technician-sheet";

// R03 : suivi d'une demande (docs/web/pages-restaurateur.md, F13, F14, F15), ouverte depuis la liste et les
// notifications. Les blocs suivent l'avancement donné par l'API : recherche, hausse des frais, technicien,
// rapport, devis, intervention (code de démarrage, compte rendu, photos, F16), messages avec le technicien (F22). Les décisions se confirment en ligne (ADR 0013) ; à l'échéance du devis, la page est relue.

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
  // Recherche en cours : l'échéance de la vague est dans le bloc de recherche (SearchRadar)
  if (request.status === "SUBMITTED" && request.dispatch && searchShown(request)) return null;
  if (request.status === "CANCELLED" && request.cancelled_at) return `Le ${at(request.cancelled_at)}`;
  return null;
}

/** Écran de recherche : demande diffusée, sans décision de hausse des frais en attente. */
function searchShown(request: ServiceRequestDetail): boolean {
  return request.status === "SUBMITTED" && request.price_increase?.status !== "PROPOSED";
}

/**
 * Phase affichée sur le bouton de statut : recherche, technicien trouvé, en route, en intervention, clôturée.
 * Lue seulement dans les champs de l'API (statut, heures de départ et d'arrivée) ; rien n'est décidé ici.
 */
type Phase = { label: string; tone: "search" | "active" | "done" | "danger" | "neutral" };

function phaseOf(request: ServiceRequestDetail): Phase {
  const assignment = request.assignment;
  switch (request.status) {
    case "DRAFT":
      return { label: "Brouillon", tone: "neutral" };
    case "SUBMITTED":
      return { label: "En recherche", tone: "search" };
    case "NO_TECHNICIAN":
      return { label: "Aucun technicien", tone: "danger" };
    case "CANCELLED":
      return { label: "Annulée", tone: "danger" };
    case "COMPLETED":
      return { label: "Clôturée", tone: "done" };
    case "IN_PROGRESS":
      return { label: "En intervention", tone: "active" };
    default:
      if (assignment?.arrived_at) return { label: "En intervention", tone: "active" };
      if (assignment?.travel_started_at) return { label: "En route", tone: "active" };
      return { label: "Technicien trouvé", tone: "search" };
  }
}

const PHASE_CLASS: Record<Phase["tone"], string> = {
  search: "bg-accent text-primary hover:bg-accent/70",
  active: "bg-primary text-primary-foreground hover:bg-primary/85",
  done: "bg-foreground text-background hover:bg-foreground/85 dark:bg-success dark:hover:bg-success/85",
  danger: "bg-destructive/10 text-destructive hover:bg-destructive/15",
  neutral: "bg-muted text-foreground hover:bg-muted/70",
};

function StatusButton({ phase }: { phase: Phase }) {
  return (
    <a
      href="#suivi"
      aria-label={`Statut : ${phase.label}. Voir le suivi`}
      className={cn(buttonVariants({ size: "touch" }), "gap-2", PHASE_CLASS[phase.tone])}
    >
      <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-current" />
      {phase.label}
    </a>
  );
}

function DiagnosisContent({ diagnosis }: { diagnosis: Diagnosis }) {
  return (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{diagnosis.cause_identified ? "Cause identifiée" : "Cause non identifiée"}</p>
      <p className="whitespace-pre-line">{diagnosis.findings}</p>
    </div>
  );
}

function quoteDeadline(quote: Quote): string | null {
  return quote.status === "SUBMITTED"
    ? quote.decision_deadline
    : quote.status === "TO_SCHEDULE"
      ? quote.scheduling_deadline
      : null;
}

function QuoteContent({ quote }: { quote: Quote }) {
  const { version } = quote;
  const money = (cents: number) => formatCents(cents, version.currency);
  const deadline = quoteDeadline(quote);
  const waiting = awaitsTechnician(quote);
  return (
    <>
      <div>
        <p className={waiting ? "font-medium" : "font-medium text-primary"}>
          {waiting ? (quote.customer_slot ? "Créneau proposé au technicien" : "En attente des créneaux du technicien") : CUSTOMER_QUOTE_STATUS[quote.status]}
          {version.number > 1 ? ` · version ${version.number}` : ""}
        </p>
        {waiting ? (
          <>
            {quote.customer_slot ? (
              <p className="mt-2 border-l-2 border-foreground pl-3">{slotText(quote.customer_slot)}</p>
            ) : null}
            <p className="mt-1 text-sm text-muted-foreground">
              {quote.customer_slot
                ? "Le technicien l'accepte ou vous en propose d'autres\u00a0: vous serez prévenu"
                : "Vous serez prévenu dès qu'il les propose. Vous pouvez aussi lui proposer le vôtre"}
              {deadline ? `. Sans accord avant le ${at(deadline)}, la demande est clôturée et seul le déplacement est dû.` : "."}
            </p>
          </>
        ) : deadline ? (
          <p className="text-sm text-muted-foreground">
            Avant {quote.status === "SUBMITTED" ? timeFormat.format(new Date(deadline)) : at(deadline)} · reste{" "}
            <Countdown deadline={deadline} />
          </p>
        ) : null}
        {quote.chosen_slot ? <p className="mt-2 border-l-2 border-primary pl-3">{slotText(quote.chosen_slot)}</p> : null}
      </div>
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
    </>
  );
}

/** Ligne d'action de la liste du bas (messages, détails), comme une ligne de réglage : icône, libellé, chevron. */
function RowLink({ icon, label, detail }: { icon: ReactNode; label: string; detail?: string }) {
  return (
    <span className="flex min-h-14 w-full items-center gap-4 py-3 text-left">
      <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center text-muted-foreground">
        {icon}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {detail ? <span className="block truncate text-sm text-muted-foreground">{detail}</span> : null}
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </span>
  );
}

type RequestData = NonNullable<Awaited<ReturnType<typeof loadRequest>>>;

/** Tout ce que la page affiche ; `null` : session perdue, `undefined` : demande introuvable. */
async function loadRequest(id: string) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const token = session.accessToken;

  const [request, history] = await Promise.all([fetchRequest(token, id), fetchStatusHistory(token, id)]);
  if (!request) return request; // session perdue : proxy.ts redirige à la prochaine navigation
  const withTechnician = request.assignment !== null;
  const started = request.status === "IN_PROGRESS" || request.status === "COMPLETED";
  const [finalPrice, review] =
    request.status === "COMPLETED"
      ? await Promise.all([fetchFinalPrice(token, id), request.assignment ? fetchReview(token, id) : undefined])
      : [undefined, undefined];
  const [diagnosis, quote, intervention, conversation, startCode, technicianCard] = withTechnician
    ? await Promise.all([
        fetchRequestDiagnosis(token, id),
        fetchRequestQuote(token, id),
        started ? fetchRequestIntervention(token, id) : undefined,
        fetchConversation(token, requestMessagesPath(id)),
        fetchRequestStartCode(token, id),
        fetchTechnicianCard(token, id),
      ])
    : [undefined, undefined, undefined, undefined, undefined, undefined];
  // Frais d'une relance, au barème du moment (l'API les recalcule ; on les affiche sur le bouton).
  const relaunchFee = request.allowed_actions.includes("relaunch")
    ? await estimateTravelFee(request.establishment.id, request.urgency)
    : null;
  return {
    request,
    history,
    finalPrice,
    review,
    diagnosis,
    quote,
    intervention,
    conversation,
    startCode,
    technicianCard,
    relaunchFee,
  };
}

/** Page préchargée depuis une liste : gardée par le navigateur seulement si tout a pu être lu. */
async function loadRequestAhead(id: string, version: string): Promise<RequestData | null> {
  "use cache: private";
  keepAhead();
  void version; // une copie par version
  try {
    const data = await loadRequest(id);
    return data && (!data.request.assignment || data.conversation) ? data : null;
  } catch {
    return null;
  }
}

async function RequestView({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: PageSearch }) {
  const { id } = await params;
  const { data, version } = await readAhead(
    searchParams,
    (maj) => loadRequestAhead(id, maj),
    () => loadRequest(id),
  );
  if (data === null) return null;
  if (data === undefined) notFound();
  const { request, history, finalPrice, review, diagnosis, quote, intervention, conversation } = data;
  const { startCode, technicianCard, relaunchFee } = data;
  const withTechnician = request.assignment !== null;

  const can = (action: string) => request.allowed_actions.includes(action);
  const currency = request.currency ?? "EUR";
  const urgency =
    request.urgency === "SCHEDULED" && request.scheduled_for
      ? `Planifiée le ${at(request.scheduled_for)}`
      : URGENCY_LABEL[request.urgency];
  const line = progress(request);
  const increase = request.price_increase;
  const assignment = request.assignment;
  const phase = phaseOf(request);
  // Refuser reste possible en attendant les créneaux du technicien, mais rien n'est alors attendu du client
  const quoteToDecide = quote ? quote.allowed_actions.some((action) => ["accept", "schedule", "choose_slot"].includes(action)) && !awaitsTechnician(quote) : false;
  const deadline = quote ? quoteDeadline(quote) : null;
  const code = startCode === undefined ? undefined : startCode.start_code;
  const technician = assignment ? technicianName(assignment.technician) : null;

  return (
    <div className="flex flex-col gap-8">
      <PreloadedPage id={request.id} version={version} />
      {/* En-tête : avec qui, quand, combien ; l'avatar à droite. */}
      <section aria-labelledby="request-heading" className="flex flex-col gap-5">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <p className="text-sm text-muted-foreground">{request.equipment.display_name}</p>
            <h1 id="request-heading" className="mt-1 text-3xl font-bold tracking-tight text-balance">
              {technician ? `Intervention avec ${technician}` : phase.tone === "search" ? "Recherche d'un technicien" : request.equipment.display_name}
            </h1>
          </div>
          {assignment && technicianCard && technician ? (
            <TechnicianSheet card={technicianCard} name={technician} />
          ) : assignment ? (
            <Avatar firstName={assignment.technician.first_name} lastName={assignment.technician.last_name} size="xl" />
          ) : (
            <span aria-hidden="true" className="flex size-16 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground">
              <UserRound className="size-7" />
            </span>
          )}
        </div>
        <dl className="flex flex-col gap-1">
          <div>
            <dt className="sr-only">Établissement et urgence</dt>
            <dd>
              {request.establishment.name} · {urgency}
            </dd>
          </div>
          <div>
            <dt className="sr-only">{request.submitted_at ? "Envoyée le" : "Créée le"}</dt>
            <dd className="text-muted-foreground">{at(request.submitted_at ?? request.created_at)}</dd>
          </div>
          {finalPrice ? (
            <div className="mt-1">
              <dt className="text-muted-foreground">Prix final</dt>
              <dd>
                <span className="block font-heading text-2xl font-semibold tabular-nums">
                  {formatCents(finalPrice.total_cents, finalPrice.currency)}
                </span>
                <span className="block text-sm text-muted-foreground tabular-nums">
                  {finalPrice.quote_total_cents !== null
                    ? `Réparation ${formatCents(finalPrice.quote_total_cents, finalPrice.currency)} TTC + déplacement ${formatCents(finalPrice.travel_fee_cents, finalPrice.currency)}`
                    : "Déplacement seul : aucune réparation réalisée"}
                </span>
              </dd>
            </div>
          ) : request.travel_fee_cents !== null ? (
            <div className="mt-1 flex items-baseline gap-2">
              <dt className="text-muted-foreground">Déplacement</dt>
              <dd className="font-heading text-2xl font-semibold tabular-nums">{formatCents(request.travel_fee_cents, currency)}</dd>
            </div>
          ) : null}
        </dl>

        <div className="flex flex-wrap gap-3">
          <StatusButton phase={phase} />
          {request.status !== "DRAFT" ? (
            <>
              <Sheet
                label="Diagnostic"
                icon={<ClipboardList aria-hidden="true" />}
                disabled={!diagnosis}
                hint={diagnosis ? undefined : "pas encore envoyé"}
              >
                {diagnosis ? <DiagnosisContent diagnosis={diagnosis} /> : null}
              </Sheet>
              <Sheet
                label={quoteToDecide ? "Devis à décider" : "Devis"}
                title="Devis"
                icon={<ReceiptText aria-hidden="true" />}
                variant={quoteToDecide ? "default" : "secondary"}
                disabled={!quote}
                hint={quote ? undefined : "pas encore envoyé"}
              >
                {quote ? <QuoteContent quote={quote} /> : null}
              </Sheet>
              {intervention ? (
                <Sheet label="Compte rendu" title="Intervention" icon={<Wrench aria-hidden="true" />}>
                  <InterventionReport
                    intervention={intervention}
                    photoHref={(photoId) =>
                      `/bff/demandes/${encodeURIComponent(request.id)}/photos/${encodeURIComponent(photoId)}`
                    }
                  />
                </Sheet>
              ) : null}
            </>
          ) : null}
        </div>
        {quoteToDecide && deadline ? (
          <p className="text-sm text-primary">
            Devis à choisir · reste <Countdown deadline={deadline} />
          </p>
        ) : quote && awaitsTechnician(quote) ? (
          <p className="text-sm text-muted-foreground">{quote.customer_slot ? "Créneau proposé : en attente de la réponse du technicien." : "Réparation à planifier : en attente des créneaux du technicien. Vous pouvez proposer le vôtre."}</p>
        ) : line ? (
          <p className="text-sm text-muted-foreground">{line}</p>
        ) : null}
        {request.status === "ASSIGNED" && assignment?.expected_arrival_at && !assignment.arrived_at ? (
          request.allowed_actions.includes("cancel") ? (
            <p className="text-sm text-primary">
              Le technicien est en retard (arrivée prévue vers {timeFormat.format(new Date(assignment.expected_arrival_at))}) : vous pouvez
              annuler sans frais.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              Arrivée prévue vers {timeFormat.format(new Date(assignment.expected_arrival_at))}
            </p>
          )
        ) : null}
        {request.status === "CANCELLED" && request.cancel_reason ? (
          <p className="border-l-2 border-border pl-3 text-sm">{request.cancel_reason}</p>
        ) : null}
      </section>

      <SearchWatch requestId={request.id} status={request.status} technician={technician} messaging={Boolean(conversation?.open)} />
      {searchShown(request) ? (
        <SearchRadar
          establishment={request.establishment.name}
          priceIncreased={request.dispatch?.price_increased ?? false}
          progress={
            request.dispatch ? (
              <SearchProgress
                key={request.dispatch.round_started_at}
                startedAt={request.dispatch.round_started_at}
                endsAt={request.dispatch.round_ends_at}
              />
            ) : undefined
          }
        />
      ) : null}

      {/* Décisions et code : les seules cartes de la page, parce qu'elles attendent la personne. */}
      {can("relaunch") ? (
        <Section id="relaunch-title" title="Aucun technicien disponible" highlight>
          <p className="max-w-prose text-sm text-muted-foreground">
            Aucun technicien n&apos;a accepté pour le moment. Relancez la recherche : elle repart des plus proches, avec
            les frais de déplacement du moment. Vous pouvez aussi supprimer la demande.
          </p>
          <RelaunchRequest
            requestId={request.id}
            newFee={relaunchFee ?? null}
            currency={currency}
            secondary={increase?.status === "PROPOSED" && can("accept_price_increase")}
          />
        </Section>
      ) : null}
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
      {assignment && code ? (
        <Section id="start-code-title" title="Code de démarrage" highlight={code.locked}>
          <StartCode
            requestId={request.id}
            code={code.code}
            locked={code.locked}
            purpose={code.purpose}
            presenceMinutes={code.presence_minutes}
            canRenew={code.allowed_actions.includes("renew")}
          />
        </Section>
      ) : assignment && code === undefined ? (
        <p role="status" className="text-sm text-muted-foreground">
          Code de démarrage indisponible pour le moment. Rechargez la page pour le voir.
        </p>
      ) : null}

      {/* Avis sur l'intervention clôturée (F23) : à donner une fois, puis affiché. */}
      {review && (review.review || review.allowed_actions.includes("review")) ? (
        <div id="avis" className="scroll-mt-6">
          <Panel id="review-title" title={review.review ? "Votre avis" : "Notez l'intervention"}>
            <RequestReview requestId={request.id} state={review} technician={technician ?? "le technicien"} />
          </Panel>
        </div>
      ) : null}

      {/* Suivi : les étapes en lignes, sans carte. */}
      <section id="suivi" aria-labelledby="timeline-title" className="flex scroll-mt-6 flex-col gap-3">
        <h2 id="timeline-title" className="text-xl font-semibold">
          Suivi
        </h2>
        <RequestTimeline steps={requestTimeline({ request, history, diagnosis, quote, intervention })} />
      </section>

      {/* Le reste en lignes qui ouvrent un panneau : la page reste courte. */}
      <ul className="divide-y divide-border border-y border-border">
        {conversation ? (
          <li id="conversation" className="scroll-mt-6">
            <ConversationSheet
              title={`Messages avec ${technician ?? "le technicien"}`}
              detail={technician ?? undefined}
              initial={conversation}
              viewerSide="CUSTOMER"
              counterpart={technician ?? "le technicien"}
              href={`/bff/demandes/${encodeURIComponent(request.id)}/messages`}
              liveId={request.id}
              tracked={request.id}
              send={sendRequestMessage.bind(null, request.id)}
              videoTarget={{ kind: "request-messages", id: request.id }}
            />
          </li>
        ) : withTechnician && conversation === undefined ? (
          <li className="py-3">
            <ConversationUnavailable />
          </li>
        ) : null}
        <li>
          <details className="group">
            <summary className="cursor-pointer list-none hover:bg-accent focus-visible:ring-2 sm:px-2 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden">
              <RowLink
                icon={<FileText className="size-5" />}
                label="Détails de la demande"
                detail={request.description}
              />
            </summary>
            <div className="flex flex-col gap-4 pb-5 pl-10">
              <p className="whitespace-pre-line">{request.description}</p>
              <MediaGallery
                items={request.attachments.map((file) =>
                  storedMediaItem(
                    `/bff/demandes/${encodeURIComponent(request.id)}/pieces/${encodeURIComponent(file.id)}`,
                    file,
                  ),
                )}
              />
              <p className="text-sm text-muted-foreground">
                {request.submitted_at ? "Envoyée" : "Créée"} le {at(request.submitted_at ?? request.created_at)} par{" "}
                {request.created_by.first_name}
              </p>
            </div>
          </details>
        </li>
      </ul>

      {can("update") || can("submit") || can("add_attachment") ? (
        <div className="flex flex-col gap-3">
          {can("update") ? (
            <Link
              href={`/demandes/nouvelle?brouillon=${encodeURIComponent(request.id)}`}
              className={buttonVariants({ variant: "outline", size: "touch", className: "self-start" })}
            >
              Modifier
            </Link>
          ) : null}
          <DraftActions requestId={request.id} canSubmit={can("submit")} canAddPhoto={can("add_attachment")} />
        </div>
      ) : null}

      {/* Brouillon ou sans technicien : « Supprimer » remplace « Annuler » (la demande quitte la liste). */}
      {can("delete") ? (
        <DeleteRequest requestId={request.id} draft={request.status === "DRAFT"} />
      ) : can("cancel") ? (
        <CancelRequest requestId={request.id} free={request.status === "ASSIGNED"} />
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

export default function RequestPage({ params, searchParams }: PageProps<"/demandes/[id]">) {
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
            <RequestView params={params} searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
