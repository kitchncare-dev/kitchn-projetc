import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ClipboardList, ReceiptText, Wrench } from "lucide-react";

import { DocumentTile, documentTilesClass } from "@/components/intervention/document-tile";
import { InterventionReport } from "@/components/intervention/intervention-report";
import { QuoteBreakdown } from "@/components/intervention/quote-breakdown";
import { MediaGallery } from "@/components/media/media-gallery";
import { ConversationUnavailable } from "@/components/messages/conversation";
import { ConversationSheet } from "@/components/messages/conversation-sheet";
import { SearchProgress } from "@/components/customer/search-progress";
import { SearchRadar } from "@/components/customer/search-radar";
import { Avatar } from "@/components/ui/avatar";
import { requestState } from "@/components/customer/request-row";
import { buttonVariants } from "@/components/ui/button-variants";
import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { BackLink, Fronton, FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { RowList, RowMeta, RowTitle, rowClass } from "@/components/ui/row-list";
import { Sheet } from "@/components/ui/sheet";
import { Status, Urgent, type StatusTone } from "@/components/ui/status";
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
import { fetchConversation, requestMessagesPath } from "@/lib/messages/server";
import {
  QUOTE_CHOICE_LABEL,
  dateTimeFormat,
  formatCents,
  quoteChoice,
  slotText,
  type Diagnosis,
  type Quote,
} from "@/lib/quote";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { Countdown } from "./countdown";
import { QuoteDecision } from "./quote-decision";
import { estimateTravelFee } from "@/lib/customer/new-request-actions";
import { CancelRequest, DeleteRequest, DraftActions, PriceIncreaseDecision, RelaunchRequest } from "./request-decisions";
import { RequestReview } from "./request-review";
import { RequestTimeline } from "./request-timeline";
import { SearchWatch } from "./search-radar";
import { StartCode } from "./start-code";
import { TechnicianSheet } from "./technician-sheet";

// R03 : suivi d'une demande (docs/web/pages-restaurateur.md, F13, F14, F15), ouverte depuis la liste et les
// notifications. Les blocs suivent l'avancement donné par l'API : recherche, hausse des frais, technicien,
// rapport, devis, intervention (code de démarrage, compte rendu, photos, F16), messages avec le technicien (F22). Les décisions se confirment en ligne (ADR 0013) ; à l'échéance du devis, la page est relue.

export const metadata: Metadata = { title: "Demande" };

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });
const at = (iso: string) => dateTimeFormat.format(new Date(iso));

/** Écran de recherche : demande diffusée, sans décision de hausse des frais en attente. */
function searchShown(request: ServiceRequestDetail): boolean {
  return request.status === "SUBMITTED" && request.price_increase?.status !== "PROPOSED";
}

/**
 * Phase affichée dans le fronton : recherche, technicien trouvé, en route, sur place, clôturée. Lue seulement dans les
 * champs de l'API (statut, heures de départ et d'arrivée) ; rien n'est décidé ici.
 */
function phaseOf(request: ServiceRequestDetail): { label: string; tone: StatusTone } {
  if (request.status === "ASSIGNED") {
    if (request.assignment?.arrived_at) return { label: "Technicien sur place", tone: "progress" };
    if (request.assignment?.travel_started_at) return { label: "Technicien en route", tone: "progress" };
  }
  return requestState(request);
}

/** État court d'un document, sous son nom. */
const QUOTE_SHORT: Record<Quote["status"], string> = {
  SUBMITTED: "À décider",
  ACCEPTED: "Accepté",
  TO_SCHEDULE: "À planifier",
  SCHEDULED: "Planifié",
  REFUSED: "Refusé",
  EXPIRED: "Expiré",
  REOPENED: "Rouvert",
};

function DiagnosisContent({ diagnosis }: { diagnosis: Diagnosis }) {
  return (
    <div className="flex flex-col gap-1">
      <Status tone={diagnosis.cause_identified ? "done" : "wait"} className="text-base">
        {diagnosis.cause_identified ? "Cause identifiée" : "Cause non identifiée"}
      </Status>
      <p className="mt-2 max-w-prose whitespace-pre-line">{diagnosis.findings}</p>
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
  const deadline = quoteDeadline(quote);
  const immediate = version.immediate_available && (quote.allowed_actions.includes("accept") || quote.status === "ACCEPTED");
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Status tone={QUOTE_TONE[quote.status]} className="text-base">
          {CUSTOMER_QUOTE_STATUS[quote.status]}
          {version.number > 1 ? ` · version ${version.number}` : ""}
        </Status>
        {deadline ? (
          <p className="text-sm text-muted-foreground">
            Avant {quote.status === "SUBMITTED" ? timeFormat.format(new Date(deadline)) : at(deadline)} · reste{" "}
            <span className="font-semibold text-foreground">
              <Countdown deadline={deadline} />
            </span>
          </p>
        ) : null}
        {quote.chosen_slot ? <p className="mt-1 font-semibold">{slotText(quote.chosen_slot)}</p> : null}
      </div>
      <QuoteBreakdown
        version={version}
        total={immediate ? { label: "Réparation immédiate, tout compris", cents: version.total_with_travel_fee_cents } : null}
      />
      {version.note ? (
        <Notice tone="plain">
          <span className="text-sm whitespace-pre-line">{version.note}</span>
        </Notice>
      ) : null}
      <QuoteDecision quote={quote} />
    </div>
  );
}

const QUOTE_TONE: Record<Quote["status"], StatusTone> = {
  SUBMITTED: "todo",
  ACCEPTED: "done",
  TO_SCHEDULE: "todo",
  SCHEDULED: "done",
  REFUSED: "off",
  EXPIRED: "off",
  REOPENED: "wait",
};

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
  // Demande clôturée : le prix final (devis réalisé + déplacement) remplace le déplacement en tête de page
  const completed = request.status === "COMPLETED";
  const [finalPrice, review] = completed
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

  const can = (action: string) => request.allowed_actions.includes(action);
  const currency = request.currency ?? "EUR";
  const urgency =
    request.urgency === "SCHEDULED" && request.scheduled_for
      ? `Planifiée le ${at(request.scheduled_for)}`
      : URGENCY_LABEL[request.urgency];
  const increase = request.price_increase;
  // Frais d'une relance, au barème du moment (l'API les recalcule ; on les affiche sur le bouton).
  const relaunchFee = request.allowed_actions.includes("relaunch")
    ? await estimateTravelFee(request.establishment.id, request.urgency)
    : null;
  const assignment = request.assignment;
  // Réparation reportée à un créneau : l'étape à lire est le rendez-vous, plus la visite de diagnostic
  const planned = quote?.status === "SCHEDULED" && !intervention && !request.closed_at ? quote.chosen_slot : null;
  const choice = quote ? quoteChoice(quote) : null;
  const phase: { label: string; tone: StatusTone } = planned
    ? { label: "Réparation planifiée", tone: "wait" }
    : choice
      ? { label: QUOTE_CHOICE_LABEL[choice], tone: "todo" }
      : phaseOf(request);
  const quoteToDecide = quote ? quote.allowed_actions.some((action) => action !== "renew_start_code") : false;
  const deadline = quote ? quoteDeadline(quote) : null;
  const code = startCode === undefined ? undefined : startCode.start_code;
  const technician = assignment ? technicianName(assignment.technician) : null;
  // Arrivée prévue : tant que le technicien n'est pas là. En retard, l'API permet d'annuler sans frais.
  const expected = request.status === "ASSIGNED" && assignment && !assignment.arrived_at ? assignment.expected_arrival_at : null;
  const late = Boolean(expected) && can("cancel");
  const reviewShown = review && (review.review || review.allowed_actions.includes("review")) ? review : null;
  const reportState = intervention ? (intervention.status === "COMPLETED" ? "Terminé" : "En cours") : undefined;

  const sentAt = request.submitted_at ?? request.created_at;

  return (
    <>
      <SearchWatch requestId={request.id} status={request.status} technician={technician} />
      <Fronton
        back={<BackLink href="/demandes">Demandes</BackLink>}
        title={request.equipment.display_name}
        lead={<EquipmentDrawing name={request.equipment.display_name} className="mt-0.5 size-14 text-muted-foreground sm:size-16" />}
        status={
          <div className="flex flex-col items-start gap-1">
            <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
              <a href="#suivi" aria-label={`Statut : ${phase.label}. Voir le suivi`} className="rounded-md hover:underline">
                <Status tone={phase.tone} className="text-base">
                  {phase.label}
                </Status>
              </a>
              {request.urgency === "URGENT" && !request.closed_at ? <Urgent>Urgente</Urgent> : null}
            </span>
            {planned ? <span className="block font-heading text-xl font-bold first-letter:uppercase">{slotText(planned)}</span> : null}
            {request.status === "CANCELLED" && request.cancelled_at ? (
              <span className="text-sm text-muted-foreground">Le {at(request.cancelled_at)}</span>
            ) : null}
          </div>
        }
        action={
          quote && quoteToDecide ? (
            <div className="flex flex-col gap-3">
              <p className="flex flex-wrap items-baseline justify-between gap-x-4 md:flex-col md:items-end">
                <span className="font-heading text-2xl font-bold">
                  {formatCents(quote.version.total_cents, quote.version.currency)}
                </span>
                <span className="text-sm text-muted-foreground">
                  Devis TTC
                  {deadline ? (
                    <>
                      {" · reste "}
                      <span className="font-semibold text-foreground">
                        <Countdown deadline={deadline} />
                      </span>
                    </>
                  ) : null}
                </span>
              </p>
              <Sheet
                label={quote.allowed_actions.includes("choose_slot") ? "Choisir un créneau" : "Décider du devis"}
                title="Devis"
                variant="default"
              >
                <QuoteContent quote={quote} />
              </Sheet>
            </div>
          ) : finalPrice ? (
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 md:flex-col md:items-end">
              <span className="text-sm text-muted-foreground">Prix final TTC</span>
              <span className="font-heading text-2xl font-bold">{formatCents(finalPrice.total_cents, finalPrice.currency)}</span>
            </p>
          ) : undefined
        }
      >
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
      </Fronton>

      <PageBody
        aside={
          <>
            <section aria-labelledby="details-title" className="flex flex-col gap-4">
              <h2 id="details-title" className="text-xl font-bold">
                La demande
              </h2>
              <p className="max-w-prose whitespace-pre-line">{request.description}</p>
              <MediaGallery
                items={request.attachments.map((file) =>
                  storedMediaItem(
                    `/bff/demandes/${encodeURIComponent(request.id)}/pieces/${encodeURIComponent(file.id)}`,
                    file,
                  ),
                )}
              />
              <Plate
                items={[
                  finalPrice?.quote_total_cents != null && {
                    label: "Réparation TTC",
                    value: formatCents(finalPrice.quote_total_cents, finalPrice.currency),
                  },
                  finalPrice
                    ? { label: "Déplacement", value: formatCents(finalPrice.travel_fee_cents, finalPrice.currency) }
                    : request.travel_fee_cents !== null && {
                        label: "Déplacement",
                        value: formatCents(request.travel_fee_cents, currency),
                      },
                  { label: "Urgence", value: urgency, wide: request.urgency === "SCHEDULED" },
                  { label: "Établissement", value: request.establishment.name, wide: true },
                  {
                    label: `${request.submitted_at ? "Envoyée" : "Créée"} par ${request.created_by.first_name}`,
                    value: at(sentAt),
                    wide: true,
                  },
                ]}
              />
            </section>
            {/* Brouillon ou sans technicien : « Supprimer » remplace « Annuler » (la demande quitte la liste). */}
            {can("delete") ? (
              <DeleteRequest requestId={request.id} draft={request.status === "DRAFT"} />
            ) : can("cancel") ? (
              <CancelRequest requestId={request.id} free={request.status === "ASSIGNED"} />
            ) : null}
          </>
        }
      >
        {late && expected ? (
          <Notice tone="warning" title="Le technicien est en retard">
            Arrivée prévue vers {timeFormat.format(new Date(expected))}. Vous pouvez annuler sans frais, en bas de page.
          </Notice>
        ) : null}
        {request.status === "CANCELLED" && request.cancel_reason ? (
          <Notice tone="plain" title="Motif de l'annulation">
            {request.cancel_reason}
          </Notice>
        ) : null}

        {/* Ce qui attend la personne : les seuls blocs cernés de la page. */}
        {can("relaunch") ? (
          <Panel id="relaunch-title" title="Aucun technicien disponible" tone="highlight">
            <p className="max-w-prose text-muted-foreground">
              Aucun technicien n&apos;a accepté pour le moment. Relancez la recherche : elle repart des plus proches, avec
              les frais de déplacement du moment. Vous pouvez aussi supprimer la demande.
            </p>
            <RelaunchRequest
              requestId={request.id}
              newFee={relaunchFee ?? null}
              currency={currency}
              secondary={increase?.status === "PROPOSED" && can("accept_price_increase")}
            />
          </Panel>
        ) : null}
        {increase?.status === "PROPOSED" && can("accept_price_increase") ? (
          <Panel id="increase-title" title="Aucun technicien n'a répondu" tone="highlight">
            <PriceIncreaseDecision
              requestId={request.id}
              currentFee={request.travel_fee_cents}
              newFee={increase.new_travel_fee_cents}
              currency={currency}
            />
          </Panel>
        ) : null}
        {can("update") || can("submit") || can("add_attachment") ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
            <DraftActions requestId={request.id} canSubmit={can("submit")} canAddPhoto={can("add_attachment")} />
            {can("update") ? (
              <Link
                href={`/demandes/nouvelle?brouillon=${encodeURIComponent(request.id)}`}
                className={buttonVariants({ variant: "outline", size: "touch" })}
              >
                Modifier
              </Link>
            ) : null}
          </div>
        ) : null}

        {assignment && technician ? (
          <section aria-labelledby="technician-title" className="flex flex-col gap-3">
            <h2 id="technician-title" className="text-xl font-bold">
              Votre technicien
            </h2>
            <RowList>
              <li>
                {technicianCard ? (
                  <TechnicianSheet
                    card={technicianCard}
                    name={technician}
                    detail={expected && !late ? `Arrivée prévue vers ${timeFormat.format(new Date(expected))}` : null}
                  />
                ) : (
                  <div className={rowClass}>
                    <Avatar firstName={assignment.technician.first_name} lastName={assignment.technician.last_name} size="lg" />
                    <span className="flex min-w-0 flex-col">
                      <RowTitle>{technician}</RowTitle>
                      {expected && !late ? <RowMeta>Arrivée prévue vers {timeFormat.format(new Date(expected))}</RowMeta> : null}
                    </span>
                  </div>
                )}
              </li>
              {conversation ? (
                <li id="conversation" className="scroll-mt-6">
                  <ConversationSheet
                    title={`Messages avec ${technician}`}
                    detail="Consignes d'accès, précisions, photos"
                    initial={conversation}
                    viewerSide="CUSTOMER"
                    counterpart={technician}
                    href={`/bff/demandes/${encodeURIComponent(request.id)}/messages`}
                    send={sendRequestMessage.bind(null, request.id)}
                    videoTarget={{ kind: "request-messages", id: request.id }}
                  />
                </li>
              ) : conversation === undefined ? (
                <li className={rowClass}>
                  <ConversationUnavailable />
                </li>
              ) : null}
            </RowList>
          </section>
        ) : null}

        {assignment && code ? (
          <Panel id="start-code-title" title="Code de démarrage" tone={code.locked ? "highlight" : "default"}>
            <StartCode
              requestId={request.id}
              code={code.code}
              locked={code.locked}
              purpose={code.purpose}
              presenceMinutes={code.presence_minutes}
              canRenew={code.allowed_actions.includes("renew")}
            />
          </Panel>
        ) : assignment && code === undefined ? (
          <p role="status" className="text-sm text-muted-foreground">
            Code de démarrage indisponible pour le moment. Rechargez la page pour le voir.
          </p>
        ) : null}

        {request.status !== "DRAFT" ? (
          <section aria-labelledby="documents-title" className="flex flex-col gap-3">
            <h2 id="documents-title" className="text-xl font-bold">
              Documents
            </h2>
            <div className={documentTilesClass}>
              <DocumentTile label="Diagnostic" state={diagnosis ? "Reçu" : undefined} icon={<ClipboardList />}>
                {diagnosis ? <DiagnosisContent diagnosis={diagnosis} /> : null}
              </DocumentTile>
              <DocumentTile
                label="Devis"
                state={quote ? QUOTE_SHORT[quote.status] : undefined}
                todo={quoteToDecide}
                icon={<ReceiptText />}
              >
                {quote ? <QuoteContent quote={quote} /> : null}
              </DocumentTile>
              <DocumentTile label="Compte rendu" title="Intervention" state={reportState} icon={<Wrench />}>
                {intervention ? (
                  <InterventionReport
                    intervention={intervention}
                    photoHref={(photoId) =>
                      `/bff/demandes/${encodeURIComponent(request.id)}/photos/${encodeURIComponent(photoId)}`
                    }
                  />
                ) : null}
              </DocumentTile>
            </div>
          </section>
        ) : null}

        {/* Avis sur l'intervention clôturée (F23) : à donner une fois, puis affiché. */}
        {reviewShown ? (
          <div id="avis" className="scroll-mt-6">
            <Panel
              id="review-title"
              title={reviewShown.review ? "Votre avis" : "Notez l'intervention"}
              tone={reviewShown.review ? "default" : "highlight"}
            >
              <RequestReview requestId={request.id} state={reviewShown} technician={technician ?? "le technicien"} />
            </Panel>
          </div>
        ) : null}

        <section id="suivi" aria-labelledby="timeline-title" className="flex scroll-mt-6 flex-col gap-3">
          <h2 id="timeline-title" className="text-xl font-bold">
            Suivi
          </h2>
          <RequestTimeline steps={requestTimeline({ request, history, diagnosis, quote, intervention })} />
        </section>
      </PageBody>
    </>
  );
}

export default function RequestPage({ params }: PageProps<"/demandes/[id]">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton />
            <PageBody>
              <RowsSkeleton rows={3} />
            </PageBody>
          </>
        }
      >
        <RequestView params={params} />
      </Suspense>
    </main>
  );
}
