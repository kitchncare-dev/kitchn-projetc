import type { Metadata } from "next";
import { ReceivedReviewBlock } from "@/components/reviews/received-review";
import { slotText } from "@/lib/quote";
import { fetchAssignmentReview } from "@/lib/technician/reviews-server";
import type { ReceivedReview } from "@/lib/technician/reviews";
import { establishmentKindLabel } from "@/lib/customer/establishment-kinds";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronDown, ClipboardList, Download, MapPin, Navigation, Phone, ReceiptText, Wrench } from "lucide-react";

import { DocumentTile, documentTilesClass } from "@/components/intervention/document-tile";
import { InterventionReport } from "@/components/intervention/intervention-report";
import { QuoteBreakdown } from "@/components/intervention/quote-breakdown";
import { MediaGallery, MediaPhoto } from "@/components/media/media-gallery";
import { ConversationUnavailable } from "@/components/messages/conversation";
import { ConversationSheet } from "@/components/messages/conversation-sheet";
import { EquipmentFacts } from "@/components/technician/equipment-facts";
import { buttonVariants } from "@/components/ui/button-variants";
import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { BackLink, Fronton, FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { RowList, RowTitle, rowClass, rowLinkClass } from "@/components/ui/row-list";
import { Status, Urgent, type StatusTone } from "@/components/ui/status";
import type { Intervention } from "@/lib/intervention";
import { addressDirectionsHref } from "@/lib/maps/directions";
import { storedMediaItem } from "@/lib/media";
import { fetchConversation, missionMessagesPath } from "@/lib/messages/server";
import type { Conversation as ConversationData } from "@/lib/messages/types";
import { getTechnicianContext } from "@/lib/technician/context";
import { sendMissionMessage } from "@/lib/technician/message-actions";
import { missionStep } from "@/lib/technician/mission-step";
import {
  OUTCOME_LABEL,
  QUOTE_STATUS_LABEL,
  dateTimeFormat,
  equipmentName,
  formatCents,
  placeAddress,
  urgencyText,
  type Diagnosis,
  type MissionHistoryItem,
  type Place,
  type Quote,
} from "@/lib/technician/offers";
import {
  fetchAssignment,
  fetchDiagnosis,
  fetchIntervention,
  fetchMissionHistoryItem,
  fetchQuote,
} from "@/lib/technician/offers-server";
import { cn } from "@/lib/utils";

import { DiagnosisForm } from "./diagnosis-form";
import { CloseWithReport, InterventionWork, StartIntervention } from "./intervention-work";
import { ProposeSlotsForm, QuoteForm } from "./quote-form";
import { TravelTracker } from "./travel-tracker";

// T13 : mission en cours (F14, F15, F16) : lieu et contact, panne, trajet et arrivée, rapport rapide, devis,
// intervention (démarrage, photos, compte rendu, fin) ou clôture avec le seul rapport ; messages avec le
// restaurant (F22). Une fois la mission terminée (historique) : résumé de la demande (sans contact), rapport,
// devis téléchargeable, compte rendu et messages.

export const metadata: Metadata = { title: "Mission" };

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

const QUOTE_TONE: Record<Quote["status"], StatusTone> = {
  SUBMITTED: "wait",
  ACCEPTED: "done",
  TO_SCHEDULE: "wait",
  SCHEDULED: "done",
  REFUSED: "off",
  EXPIRED: "off",
  REOPENED: "todo",
};

/** État court du devis, dans sa case. */
const QUOTE_SHORT: Record<Quote["status"], string> = {
  SUBMITTED: "Envoyé",
  ACCEPTED: "Accepté",
  TO_SCHEDULE: "À planifier",
  SCHEDULED: "Planifié",
  REFUSED: "Refusé",
  EXPIRED: "Expiré",
  REOPENED: "Rouvert",
};

function QuoteSummary({ quote }: { quote: Quote }) {
  const { version } = quote;
  const deadline =
    quote.status === "SUBMITTED"
      ? `Choix du client attendu avant ${timeFormat.format(new Date(quote.decision_deadline))}`
      : quote.status === "TO_SCHEDULE" && quote.scheduling_deadline
        ? quote.version.slots.length
          ? `Créneau à choisir avant le ${dateTimeFormat.format(new Date(quote.scheduling_deadline))}`
          : `Le client planifie la réparation : proposez vos créneaux avant le ${dateTimeFormat.format(new Date(quote.scheduling_deadline))}`
        : null;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Status tone={QUOTE_TONE[quote.status]} className="text-base">
          {QUOTE_STATUS_LABEL[quote.status]}
          {version.number > 1 ? ` · version ${version.number}` : ""}
        </Status>
        {deadline ? <p className="text-sm text-muted-foreground">{deadline}</p> : null}
        {quote.chosen_slot ? <p className="mt-1 font-semibold">Intervention prévue le {slotText(quote.chosen_slot)}</p> : null}
      </div>
      <QuoteBreakdown
        version={version}
        total={{ label: "Total avec déplacement", cents: version.total_with_travel_fee_cents }}
      />
      {version.slots.length > 0 && !quote.chosen_slot ? (
        <div>
          <p className="text-sm font-semibold">Créneaux proposés</p>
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
    // Mission terminée : la demande n'est plus lisible en entier ; son résumé, le rapport, le devis, le compte rendu
    // et les messages le sont encore (historique, F16).
    const [summary, diagnosis, quote, done, conversation, review] = await Promise.all([
      fetchMissionHistoryItem(token, id),
      fetchDiagnosis(token, id),
      fetchQuote(token, id),
      fetchIntervention(token, id),
      fetchConversation(token, missionMessagesPath(id)),
      fetchAssignmentReview(token, id),
    ]);
    if (summary === null) return null;
    if (!summary) notFound();
    return (
      <CompletedMission
        summary={summary}
        diagnosis={diagnosis ?? undefined}
        quote={quote ?? undefined}
        intervention={done ?? undefined}
        conversation={conversation ?? undefined}
        review={review?.review ?? undefined}
      />
    );
  }
  const request = assignment.service_request;
  const onSite = request.status === "IN_PROGRESS" || assignment.arrival.status === "CONFIRMED";
  const [[diagnosis, quote, intervention], conversation] = await Promise.all([
    onSite
      ? Promise.all([fetchDiagnosis(token, id), fetchQuote(token, id), fetchIntervention(token, id)])
      : Promise.resolve([undefined, undefined, undefined] as const),
    fetchConversation(token, missionMessagesPath(id)),
  ]);
  const started = intervention ?? undefined;
  const startable = !started && (quote?.status === "ACCEPTED" || quote?.status === "SCHEDULED");
  const closable =
    Boolean(diagnosis) && !started && (!quote || quote.status === "EXPIRED");
  const { place } = request;
  const step = missionStep(assignment);
  const fee = formatCents(request.technician_fee_cents ?? request.travel_fee_cents, request.currency);
  const address = placeAddress(place);

  const travelBlock = (
    <TravelTracker
      key={`${assignment.arrival.confirmed_at ?? "en-route"}:${assignment.lateness?.reply_before ?? ""}`}
      assignmentId={assignment.id}
      initialArrival={assignment.arrival}
      initialTravelStartedAt={assignment.travel_started_at}
      canStart={assignment.allowed_actions.includes("start_travel")}
      canSend={assignment.allowed_actions.includes("send_position") && assignment.arrival.status !== "CONFIRMED"}
      canEnterCode={assignment.allowed_actions.includes("enter_start_code")}
      initialLateness={assignment.lateness}
      canWithdraw={assignment.allowed_actions.includes("withdraw")}
    />
  );
  const quoteNeedsWork = !quote || quote.allowed_actions.includes("propose_slots") || quote.allowed_actions.includes("revise");
  const quoteBlock = (
    <>
      {quote ? <QuoteSummary quote={quote} /> : null}
      {quote && downloadable(quote) ? <QuoteDownload assignmentId={assignment.id} /> : null}
      {!quote ? (
        <QuoteForm assignmentId={assignment.id} revise={false} />
      ) : quote.allowed_actions.includes("propose_slots") ? (
        <div className="border-t border-border pt-5">
          <ProposeSlotsForm assignmentId={assignment.id} />
        </div>
      ) : quote.allowed_actions.includes("revise") ? (
        <div className="flex flex-col gap-3 border-t border-border pt-5">
          <h3 className="text-lg font-bold">Nouvelle version</h3>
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
    </>
  );

  // L'action du moment passe en tête, dans le seul bloc cerné de la page ; elle porte la touche jaune (2026-12-18).
  type Primary = "intervention" | "start" | "close" | "diagnosis" | "quote" | "waiting" | "travel";
  const primary: Primary = started
    ? "intervention"
    : startable && quote
      ? "start"
      : closable && quote // devis expiré : il ne reste que la clôture
        ? "close"
        : onSite && !diagnosis
          ? "diagnosis"
          : onSite && diagnosis && quoteNeedsWork
            ? "quote"
            : onSite && quote
              ? "waiting" // devis envoyé : c'est au client de choisir, rien n'est demandé au technicien
              : "travel";
  const name = equipmentName(request.equipment);

  return (
    <>
      <Fronton
        back={<BackLink href="/technicien/affectations">Missions</BackLink>}
        title={name}
        lead={<EquipmentDrawing name={name} className="mt-0.5 size-14 text-muted-foreground sm:size-16" />}
        meta={<p>{[place.name, address].filter(Boolean).join(", ")}</p>}
        status={
          <span className="flex flex-wrap items-center gap-x-4 gap-y-1">
            {primary === "waiting" && quote ? (
              <Status tone={QUOTE_TONE[quote.status]} className="text-base">
                Devis {QUOTE_STATUS_LABEL[quote.status].toLowerCase()}
              </Status>
            ) : primary === "start" && quote ? (
              <Status tone="todo" className="text-base">
                {quote.chosen_slot ? `Réparation le ${slotText(quote.chosen_slot)}` : "Devis accepté : à vous de démarrer"}
              </Status>
            ) : primary === "quote" && quote?.status === "TO_SCHEDULE" ? (
              <Status tone="todo" className="text-base">
                Créneaux à proposer au client
              </Status>
            ) : (
              <Status tone={started ? "todo" : step.tone} className="text-base">
                {started ? "Intervention en cours" : step.label}
              </Status>
            )}
            {request.urgency === "URGENT" ? <Urgent /> : null}
          </span>
        }
        action={
          address || place.contact_phone ? (
            <div className="flex gap-3 [&>*]:flex-1">
              {address ? (
                <a
                  href={addressDirectionsHref(address)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={buttonVariants({ variant: "outline", size: "touch" })}
                >
                  <Navigation aria-hidden="true" />
                  Itinéraire
                </a>
              ) : null}
              {place.contact_phone ? (
                <a
                  href={`tel:${place.contact_phone.replace(/[^\d+]/g, "")}`}
                  className={buttonVariants({ variant: "outline", size: "touch" })}
                >
                  <Phone aria-hidden="true" />
                  Appeler
                </a>
              ) : null}
            </div>
          ) : undefined
        }
      />

      <PageBody
        aside={
          <>
            <PlaceSection place={place}>
              {place.contact_name || place.contact_phone ? (
                <p>
                  {place.contact_name ?? "Contact"}
                  {place.contact_phone ? ` · ${place.contact_phone}` : ""}
                </p>
              ) : null}
              {place.access_instructions ? (
                <Notice tone="plain" title="Accès">
                  {place.access_instructions}
                </Notice>
              ) : null}
              {place.has_access_photo ? (
                <MediaPhoto
                  item={{
                    src: `/bff/technicien/missions/${encodeURIComponent(assignment.id)}/photo-acces`,
                    kind: "image",
                    name: "Photo pour trouver le lieu",
                    alt: "Photo jointe par le restaurant pour trouver le lieu",
                  }}
                  caption="Photo pour trouver le lieu · Agrandir"
                />
              ) : null}
            </PlaceSection>
            <Panel id="problem-title" title="Panne">
              <p className="max-w-prose whitespace-pre-line">{request.description}</p>
              <MediaGallery
                items={request.attachments.map((file) =>
                  storedMediaItem(
                    `/bff/technicien/missions/${encodeURIComponent(assignment.id)}/pieces/${encodeURIComponent(file.id)}`,
                    file,
                  ),
                )}
              />
              <EquipmentFacts equipment={request.equipment} />
            </Panel>
            <Panel id="offer-title" title="Votre accord">
              <Plate
                items={[
                  { label: "Déplacement perçu", value: fee },
                  { label: "Délai", value: urgencyText(request.urgency, request.scheduled_for), wide: request.urgency === "SCHEDULED" },
                  { label: "Acceptée le", value: dateTimeFormat.format(new Date(assignment.assigned_at)), wide: true },
                ]}
              />
            </Panel>
          </>
        }
      >
        {primary === "intervention" && started ? (
          <Panel id="intervention-title" title="Intervention" tone="highlight">
            {started.status === "STARTED" ? (
              <>
                <p className="text-sm text-muted-foreground">Démarrée le {dateTimeFormat.format(new Date(started.started_at))}</p>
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
          </Panel>
        ) : null}
        {primary === "start" && quote ? (
          <Panel id="start-title" title="Démarrer l'intervention" tone="highlight">
            <p className="text-sm text-muted-foreground">
              {quote.status === "SCHEDULED"
                ? `Au créneau prévu, avec le code du client ou après ${assignment.arrival.required_minutes} minutes sur place.`
                : "Le client a accepté la réparation immédiate."}
            </p>
            <StartIntervention
              assignmentId={assignment.id}
              scheduled={quote.status === "SCHEDULED"}
              initialPresence={assignment.scheduled_start}
              canSendPosition={assignment.allowed_actions.includes("send_position")}
              requiredMinutes={assignment.arrival.required_minutes}
            />
          </Panel>
        ) : null}
        {primary === "close" ? (
          <Panel id="close-title" title="Clôture" tone="highlight">
            <p className="text-sm text-muted-foreground">
              Le devis n&apos;a pas abouti. Clôturez avec votre rapport.
            </p>
            <CloseWithReport assignmentId={assignment.id} />
          </Panel>
        ) : null}
        {primary === "diagnosis" ? (
          <Panel id="diagnosis-title" title="Rapport rapide" tone="highlight">
            <DiagnosisForm assignmentId={assignment.id} />
          </Panel>
        ) : null}
        {primary === "quote" ? (
          <Panel id="quote-title" title="Devis" tone="highlight">
            {quoteBlock}
            {closable ? (
              <div className="flex flex-col gap-3 border-t border-border pt-5">
                <p className="text-sm text-muted-foreground">Pas de réparation à proposer ? Clôturez avec votre rapport, sans devis.</p>
                <CloseWithReport assignmentId={assignment.id} />
              </div>
            ) : null}
          </Panel>
        ) : null}
        {primary === "travel" ? (
          <Panel id="travel-title" title="Trajet et arrivée" tone="highlight">
            {travelBlock}
          </Panel>
        ) : null}

        {onSite ? (
          <MissionDocuments
            assignmentId={assignment.id}
            diagnosis={diagnosis ?? undefined}
            quote={quote ?? undefined}
            intervention={started}
          >
            {/* Le devis à compléter est déjà en tête de page : sa case ne montre alors que le document envoyé. */}
            {primary !== "quote" ? quoteBlock : quote ? <QuoteSummary quote={quote} /> : null}
          </MissionDocuments>
        ) : null}

        {conversation !== null || primary !== "travel" ? (
          <RowList>
            {conversation ? (
              <MissionConversationRow assignmentId={assignment.id} conversation={conversation} counterpart={place.name ?? "le restaurant"} />
            ) : conversation === undefined ? (
              <li className={rowClass}>
                <ConversationUnavailable />
              </li>
            ) : null}
            {primary !== "travel" ? <Fold title="Trajet et arrivée">{travelBlock}</Fold> : null}
          </RowList>
        ) : null}
      </PageBody>
    </>
  );
}

/** Rapport, devis et compte rendu, chacun dans sa case. `children` : le contenu de la case « Devis ». */
function MissionDocuments({
  assignmentId,
  diagnosis,
  quote,
  intervention,
  children,
}: {
  assignmentId: string;
  diagnosis?: Diagnosis;
  quote?: Quote;
  intervention?: Intervention;
  children: ReactNode;
}) {
  return (
    <Panel id="documents-title" title="Documents">
      <div className={documentTilesClass}>
        <DocumentTile label="Rapport" title="Rapport rapide" state={diagnosis ? "Envoyé" : undefined} icon={<ClipboardList />}>
          {diagnosis ? (
            <div className="flex flex-col gap-3">
              <Status tone={diagnosis.cause_identified ? "done" : "wait"} className="text-base">
                {diagnosis.cause_identified ? "Cause identifiée" : "Cause non identifiée"}
              </Status>
              <p className="max-w-prose whitespace-pre-line">{diagnosis.findings}</p>
              <p className="text-sm text-muted-foreground">Envoyé le {dateTimeFormat.format(new Date(diagnosis.created_at))}</p>
            </div>
          ) : null}
        </DocumentTile>
        <DocumentTile
          label="Devis"
          state={quote ? QUOTE_SHORT[quote.status] : undefined}
          todo={quote ? QUOTE_TONE[quote.status] === "todo" : false}
          icon={<ReceiptText />}
        >
          <div className="flex flex-col gap-4">{children}</div>
        </DocumentTile>
        <DocumentTile
          label="Compte rendu"
          title="Intervention"
          state={intervention ? (intervention.status === "COMPLETED" ? "Terminé" : "En cours") : undefined}
          icon={<Wrench />}
        >
          {intervention ? <InterventionReport intervention={intervention} photoHref={photoHref(assignmentId)} /> : null}
        </DocumentTile>
      </div>
    </Panel>
  );
}

/** Adresse du lieu, commune à la mission en cours et à la mission terminée. */
function PlaceSection({
  place,
  children,
}: {
  place: Pick<Place, "name" | "address_line1" | "address_line2" | "postal_code" | "city"> & { kind?: string | null };
  children?: ReactNode;
}) {
  return (
    <Panel id="place-title" title={children ? "Lieu et contact" : "Lieu"}>
      <address className="not-italic">
        {place.name ? <span className="block font-semibold">{place.name}</span> : null}
        {establishmentKindLabel(place.kind) ? (
          <span className="block text-sm text-muted-foreground">{establishmentKindLabel(place.kind)}</span>
        ) : null}
        {place.address_line1 ? <span className="block">{place.address_line1}</span> : null}
        {place.address_line2 ? <span className="block">{place.address_line2}</span> : null}
        <span className="block">
          {place.postal_code} {place.city}
        </span>
      </address>
      {children}
    </Panel>
  );
}

/** Ligne qui se déplie sur place : le suivi de position reste actif même repliée. */
function Fold({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li>
      <details className="group">
        <summary className={cn(rowLinkClass, "list-none [&::-webkit-details-marker]:hidden")}>
          <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted">
            <MapPin className="size-6" />
          </span>
          <RowTitle className="min-w-0 flex-1">{title}</RowTitle>
          <ChevronDown aria-hidden="true" className="size-5 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-4 px-4 pb-5 sm:px-3">{children}</div>
      </details>
    </li>
  );
}

const photoHref = (assignmentId: string) => (photoId: string) =>
  `/bff/technicien/missions/${encodeURIComponent(assignmentId)}/photos/${encodeURIComponent(photoId)}`;

function MissionConversationRow({
  assignmentId,
  conversation,
  counterpart,
}: {
  assignmentId: string;
  conversation: ConversationData;
  counterpart: string;
}) {
  return (
    <li id="conversation" className="scroll-mt-6">
      <ConversationSheet
        title={`Messages avec ${counterpart}`}
        detail={counterpart}
        initial={conversation}
        viewerSide="TECHNICIAN"
        counterpart={counterpart}
        href={`/bff/technicien/missions/${encodeURIComponent(assignmentId)}/messages`}
        send={sendMissionMessage.bind(null, assignmentId)}
        videoTarget={{ kind: "mission-messages", id: assignmentId }}
      />
    </li>
  );
}

/** Mission terminée : proposition, rapport, devis et compte rendu en tête ; messagerie toujours ouverte. */
const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

/** Devis accepté (immédiat ou planifié) : document téléchargeable, déplacement compris ou non. */
const downloadable = (quote: Quote) => quote.status === "ACCEPTED" || quote.status === "SCHEDULED";

function QuoteDownload({ assignmentId }: { assignmentId: string }) {
  return (
    <Link
      href={`/technicien/affectations/${encodeURIComponent(assignmentId)}/devis`}
      className={buttonVariants({ variant: "outline", size: "touch", className: "self-start" })}
    >
      <Download aria-hidden="true" className="size-4" />
      Télécharger le devis
    </Link>
  );
}

function CompletedMission({
  summary,
  diagnosis,
  quote,
  intervention,
  conversation,
  review,
}: {
  summary: MissionHistoryItem;
  diagnosis?: Diagnosis;
  quote?: Quote;
  intervention?: Intervention;
  conversation?: ConversationData;
  /** Avis du client (F23), lien de la notification « nouvel avis » : `#avis`. */
  review?: ReceivedReview;
}) {
  const assignmentId = summary.id;
  const { place } = summary;
  return (
    <>
      <Fronton
        back={<BackLink href="/technicien/affectations?onglet=historique">Missions terminées</BackLink>}
        title={summary.equipment_name}
        lead={<EquipmentDrawing name={summary.equipment_name} className="mt-0.5 size-14 text-muted-foreground sm:size-16" />}
        meta={<p>{[place.name, place.city].filter(Boolean).join(", ")}</p>}
        status={
          <Status tone="done" className="text-base">
            {OUTCOME_LABEL[summary.outcome]} le {dayFormat.format(new Date(summary.completed_at))}
          </Status>
        }
        action={
          summary.technician_fee_cents !== null ? (
            <p className="flex flex-wrap items-baseline justify-between gap-x-4 md:flex-col md:items-end">
              <span className="text-sm text-muted-foreground">Déplacement perçu</span>
              <span className="font-heading text-2xl font-bold">{formatCents(summary.technician_fee_cents, "EUR")}</span>
            </p>
          ) : undefined
        }
      />
      <PageBody
        aside={
          <>
            <PlaceSection place={place} />
            <Panel id="problem-title" title="Panne">
              <p className="max-w-prose whitespace-pre-line">{summary.description}</p>
              <p className="text-sm text-muted-foreground">
                Proposition acceptée le {dateTimeFormat.format(new Date(summary.assigned_at))}
              </p>
            </Panel>
          </>
        }
      >
        <MissionDocuments assignmentId={assignmentId} diagnosis={diagnosis} quote={quote} intervention={intervention}>
          {quote ? (
            <>
              <QuoteSummary quote={quote} />
              {downloadable(quote) ? <QuoteDownload assignmentId={assignmentId} /> : null}
            </>
          ) : null}
        </MissionDocuments>
        {review ? (
          <Panel id="avis" title="Avis du client" className="scroll-mt-24">
            <ReceivedReviewBlock review={review} />
          </Panel>
        ) : null}
        <RowList>
          {conversation ? (
            <MissionConversationRow assignmentId={assignmentId} conversation={conversation} counterpart={place.name ?? "le restaurant"} />
          ) : (
            <li className={rowClass}>
              <ConversationUnavailable />
            </li>
          )}
        </RowList>
      </PageBody>
    </>
  );
}

export default function MissionPage({ params }: PageProps<"/technicien/affectations/[id]">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton action />
            <PageBody>
              <RowsSkeleton rows={3} />
            </PageBody>
          </>
        }
      >
        <Mission params={params} />
      </Suspense>
    </main>
  );
}
