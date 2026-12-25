import type { Metadata } from "next";
import { ReceivedReviewBlock } from "@/components/reviews/received-review";
import { fetchAssignmentReview } from "@/lib/technician/reviews-server";
import type { ReceivedReview } from "@/lib/technician/reviews";
import { establishmentKindLabel } from "@/lib/customer/establishment-kinds";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, ClipboardList, Download, Handshake, Navigation, Phone, ReceiptText, Wrench } from "lucide-react";

import { InterventionReport } from "@/components/intervention/intervention-report";
import { MediaGallery, MediaPhoto } from "@/components/media/media-gallery";
import { ConversationUnavailable } from "@/components/messages/conversation";
import { ConversationSheet } from "@/components/messages/conversation-sheet";
import { MissionWatch } from "@/components/offline/live-updates";
import { PreloadedPage } from "@/lib/offline/preload";
import { keepAhead, readAhead, type PageSearch } from "@/lib/offline/preload-server";
import { EquipmentFacts } from "@/components/technician/equipment-facts";
import { buttonVariants } from "@/components/ui/button-variants";
import { Panel } from "@/components/ui/panel";
import { Sheet } from "@/components/ui/sheet";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { StatusPill } from "@/components/ui/status-pill";
import type { Intervention } from "@/lib/intervention";
import { storedMediaItem } from "@/lib/media";
import { fetchConversation, missionMessagesPath } from "@/lib/messages/server";
import type { Conversation as ConversationData } from "@/lib/messages/types";
import { getTechnicianContext } from "@/lib/technician/context";
import { sendMissionMessage } from "@/lib/technician/message-actions";
import { missionStep } from "@/lib/technician/mission-step";
import {
  LINE_KIND_LABEL,
  OUTCOME_LABEL,
  QUOTE_STATUS_LABEL,
  dateTimeFormat,
  equipmentName,
  formatCents,
  urgencyText,
  type Diagnosis,
  type MissionHistoryItem,
  type Quote,
} from "@/lib/technician/offers";
import {
  fetchAssignment,
  fetchDiagnosis,
  fetchIntervention,
  fetchMissionHistoryItem,
  fetchQuote,
} from "@/lib/technician/offers-server";

import { DiagnosisForm } from "./diagnosis-form";
import { CloseWithReport, InterventionWork, StartIntervention } from "./intervention-work";
import { awaitsTechnician } from "@/lib/quote";
import { CustomerSlot, ProposeSlotsForm, QuoteForm } from "./quote-form";
import { TravelTracker } from "./travel-tracker";

// T13 : mission en cours (F14, F15, F16) : lieu et contact, panne, trajet et arrivée, rapport rapide, devis,
// intervention (démarrage, photos, compte rendu, fin) ou clôture avec le seul rapport ; messages avec le
// restaurant (F22). Une fois la mission terminée (historique) : résumé de la demande (sans contact), rapport,
// devis téléchargeable, compte rendu et messages.

export const metadata: Metadata = { title: "Mission" };

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

function slotText(slot: { starts_at: string; ends_at: string }) {
  return `${dateTimeFormat.format(new Date(slot.starts_at))} – ${timeFormat.format(new Date(slot.ends_at))}`;
}

function QuoteSummary({ quote }: { quote: Quote }) {
  const { version } = quote;
  const deadline =
    quote.status === "SUBMITTED"
      ? `Choix du client attendu avant ${timeFormat.format(new Date(quote.decision_deadline))}`
      : quote.status === "TO_SCHEDULE" && quote.scheduling_deadline
        ? quote.customer_slot
          ? `Votre réponse est attendue avant le ${dateTimeFormat.format(new Date(quote.scheduling_deadline))}`
          : quote.version.slots.length
          ? `Créneau à choisir avant le ${dateTimeFormat.format(new Date(quote.scheduling_deadline))}`
          : `Le client planifie la réparation : proposez vos créneaux avant le ${dateTimeFormat.format(new Date(quote.scheduling_deadline))}`
        : null;
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="font-medium">
          {awaitsTechnician(quote) ? (quote.customer_slot ? "À planifier : le client propose un créneau" : "À planifier : à vous de proposer des créneaux") : QUOTE_STATUS_LABEL[quote.status]}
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
          ["Frais de déplacement facturés au client", version.travel_fee_cents],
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

type MissionData = Exclude<Awaited<ReturnType<typeof loadMission>>, null | undefined>;

/** Tout ce que la page affiche ; `null` : session perdue, `undefined` : mission introuvable. */
async function loadMission(id: string) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const token = context.session.accessToken;
  const assignment = await fetchAssignment(token, id);
  if (assignment === null) return null;
  if (assignment === undefined) {
    // Mission terminée : la demande n'est plus lisible en entier ; son résumé, le rapport, le devis, le compte rendu
    // et les messages le sont encore (historique, F16).
    const [summary, diagnosis, quote, intervention, conversation, review] = await Promise.all([
      fetchMissionHistoryItem(token, id),
      fetchDiagnosis(token, id),
      fetchQuote(token, id),
      fetchIntervention(token, id),
      fetchConversation(token, missionMessagesPath(id)),
      fetchAssignmentReview(token, id),
    ]);
    if (!summary) return summary;
    return { completed: true as const, summary, diagnosis, quote, intervention, conversation, review };
  }
  const onSite = assignment.service_request.status === "IN_PROGRESS" || assignment.arrival.status === "CONFIRMED";
  const [[diagnosis, quote, intervention], conversation] = await Promise.all([
    onSite
      ? Promise.all([fetchDiagnosis(token, id), fetchQuote(token, id), fetchIntervention(token, id)])
      : Promise.resolve([undefined, undefined, undefined] as const),
    fetchConversation(token, missionMessagesPath(id)),
  ]);
  return { completed: false as const, assignment, onSite, diagnosis, quote, intervention, conversation };
}

/** Page préchargée depuis une liste : gardée par le navigateur seulement si tout a pu être lu. */
async function loadMissionAhead(id: string, version: string): Promise<MissionData | null> {
  "use cache: private";
  keepAhead();
  void version; // une copie par version
  try {
    const data = await loadMission(id);
    return data?.conversation ? data : null;
  } catch {
    return null;
  }
}

async function Mission({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: PageSearch }) {
  const { id } = await params;
  const { data, version } = await readAhead(
    searchParams,
    (maj) => loadMissionAhead(id, maj),
    () => loadMission(id),
  );
  if (data === null) return null;
  if (data === undefined) notFound();
  if (data.completed)
    return (
      <>
        <PreloadedPage id={id} version={version} />
        <CompletedMission
          summary={data.summary}
          diagnosis={data.diagnosis ?? undefined}
          quote={data.quote ?? undefined}
          intervention={data.intervention ?? undefined}
          conversation={data.conversation ?? undefined}
          review={data.review?.review ?? undefined}
        />
      </>
    );
  const { assignment, onSite, diagnosis, quote, intervention, conversation } = data;
  const request = assignment.service_request;
  const started = intervention ?? undefined;
  const startable = !started && (quote?.status === "ACCEPTED" || quote?.status === "SCHEDULED");
  const closable =
    Boolean(diagnosis) && !started && (!quote || quote.status === "EXPIRED");
  // Rapport envoyé, pas encore de devis : le devis est facultatif (F15), les deux suites restent ouvertes. Cause
  // identifiée : le devis en tête, la clôture repliée ; sinon l'inverse.
  const quoteFirst = closable && !quote && Boolean(diagnosis?.cause_identified);
  const interventionSection = started ? (
    <Panel id="intervention-title" title="Intervention" tone="highlight">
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
    </Panel>
  ) : null;
  const { place } = request;
  const step = missionStep(assignment);
  const fee = formatCents(request.technician_fee_cents ?? request.travel_fee_cents, request.currency);
  const address = [place.address_line1, place.address_line2, `${place.postal_code ?? ""} ${place.city ?? ""}`.trim()]
    .filter(Boolean)
    .join(", ");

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
  const diagnosisBlock = diagnosis ? (
    <div className="flex flex-col gap-1">
      <p className="font-medium">{diagnosis.cause_identified ? "Cause identifiée" : "Cause pas encore identifiée"}</p>
      <p className="whitespace-pre-line">{diagnosis.findings}</p>
      <p className="text-sm text-muted-foreground">Envoyé le {dateTimeFormat.format(new Date(diagnosis.created_at))}</p>
    </div>
  ) : (
    <DiagnosisForm assignmentId={assignment.id} />
  );
  const quoteNeedsWork = !quote || ["accept_slot", "propose_slots", "revise"].some((action) => quote.allowed_actions.includes(action));
  const quoteBlock = (
    <>
      {quote ? <QuoteSummary quote={quote} /> : null}
      {quote && downloadable(quote) ? <QuoteDownload assignmentId={assignment.id} /> : null}
      {!quote ? (
        <QuoteForm assignmentId={assignment.id} revise={false} />
      ) : quote.allowed_actions.includes("propose_slots") ? (
        <div className="mt-4 border-t border-border pt-6">
          {quote.customer_slot ? (
            <CustomerSlot
              key={quote.customer_slot.starts_at}
              assignmentId={assignment.id}
              slot={quote.customer_slot}
              text={slotText(quote.customer_slot)}
              acceptable={quote.allowed_actions.includes("accept_slot")}
            />
          ) : (
            <ProposeSlotsForm assignmentId={assignment.id} />
          )}
        </div>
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
    </>
  );

  const closeBlock = (
    <>
      <p className="text-sm text-muted-foreground">
        {quote ? "Le devis n'a pas abouti." : "Pas de réparation à proposer ?"} Clôturez avec votre rapport.
      </p>
      <CloseWithReport assignmentId={assignment.id} />
    </>
  );

  // L'action du moment passe en tête, dans la seule carte de la page ; le reste se replie en lignes (2026-12-18).
  type Primary = "intervention" | "start" | "close" | "diagnosis" | "quote" | "travel";
  const primary: Primary = started
    ? "intervention"
    : startable && quote
      ? "start"
      : closable && !quoteFirst
        ? "close"
        : onSite && !diagnosis
          ? "diagnosis"
          : onSite && diagnosis && quoteNeedsWork
            ? "quote"
            : "travel";

  return (
    <div className="flex flex-col gap-6">
      <MissionWatch assignmentId={assignment.id} />
      <PreloadedPage id={assignment.id} version={version} />
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <EquipmentIcon name={equipmentName(request.equipment)} />
          <h1 className="text-3xl font-bold tracking-tight text-balance">{equipmentName(request.equipment)}</h1>
        </div>
        <p className="text-muted-foreground">
          {urgencyText(request.urgency, request.scheduled_for)} · vous percevez{" "}
          <span className="font-medium text-foreground tabular-nums">{fee}</span> pour le déplacement
        </p>
        <StatusPill tone={started || step.action ? "action" : "ink"}>{started ? "Intervention en cours" : step.label}</StatusPill>
        <div className="mt-1 flex flex-wrap gap-3">
          {address ? (
            <a
              href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={buttonVariants({ variant: "secondary", size: "touch" })}
            >
              <Navigation aria-hidden="true" />
              Itinéraire
            </a>
          ) : null}
          {place.contact_phone ? (
            <a
              href={`tel:${place.contact_phone.replace(/[^\d+]/g, "")}`}
              className={buttonVariants({ variant: "secondary", size: "touch" })}
            >
              <Phone aria-hidden="true" />
              Appeler
            </a>
          ) : null}
          {quote && primary !== "quote" ? (
            <Sheet label="Devis" icon={<ReceiptText aria-hidden="true" />}>
              {quoteBlock}
            </Sheet>
          ) : null}
        </div>
      </div>

      {primary === "intervention" ? interventionSection : null}
      {primary === "start" && quote ? (
        <Panel id="start-title" title="Intervention" tone="highlight">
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
          {closeBlock}
        </Panel>
      ) : null}
      {primary === "diagnosis" ? (
        <Panel id="diagnosis-title" title="Rapport rapide" tone="highlight">
          {diagnosisBlock}
        </Panel>
      ) : null}
      {primary === "quote" ? (
        <Panel id="quote-title" title="Devis" tone="highlight">
          {quoteBlock}
        </Panel>
      ) : null}
      {primary === "travel" ? (
        <Panel id="travel-title" title="Trajet et arrivée" tone="highlight">
          {travelBlock}
        </Panel>
      ) : null}

      <ul className="divide-y divide-border border-y border-border">
        {closable && primary === "quote" ? <Fold title="Clôturer sans devis">{closeBlock}</Fold> : null}
        {closable && !quote && primary === "close" ? <Fold title="Proposer un devis">{quoteBlock}</Fold> : null}
        {conversation ? (
          <MissionConversationRow assignmentId={assignment.id} conversation={conversation} counterpart={place.name ?? "le restaurant"} />
        ) : conversation === undefined ? (
          <li className="py-3">
            <ConversationUnavailable />
          </li>
        ) : null}
        <Fold title="Lieu et contact" detail={place.name ?? address}>
          <address className="not-italic">
            {place.name ? <span className="block font-medium">{place.name}</span> : null}
            {establishmentKindLabel(place.kind) ? (
              <span className="block text-sm text-muted-foreground">{establishmentKindLabel(place.kind)}</span>
            ) : null}
            {place.address_line1 ? <span className="block">{place.address_line1}</span> : null}
            {place.address_line2 ? <span className="block">{place.address_line2}</span> : null}
            <span className="block">
              {place.postal_code} {place.city}
            </span>
          </address>
          {place.contact_name || place.contact_phone ? (
            <p className="text-sm">
              {place.contact_name ?? "Contact"}
              {place.contact_phone ? ` · ${place.contact_phone}` : ""}
            </p>
          ) : null}
          {place.access_instructions ? (
            <p className="border-l-2 border-border pl-3 text-sm">
              <span className="font-medium">Accès : </span>
              {place.access_instructions}
            </p>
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
        </Fold>
        <Fold title="Panne" detail={request.description}>
          <p className="whitespace-pre-line">{request.description}</p>
          <MediaGallery
            items={request.attachments.map((file) =>
              storedMediaItem(
                `/bff/technicien/missions/${encodeURIComponent(assignment.id)}/pieces/${encodeURIComponent(file.id)}`,
                file,
              ),
            )}
          />
          <EquipmentFacts equipment={request.equipment} />
        </Fold>
        {primary !== "travel" ? <Fold title="Trajet et arrivée">{travelBlock}</Fold> : null}
        {onSite && diagnosis && primary !== "diagnosis" ? <Fold title="Rapport rapide">{diagnosisBlock}</Fold> : null}
        {started && primary !== "intervention" ? <Fold title="Intervention">{interventionSection}</Fold> : null}
        <li>
          <ProposalSheet
            acceptedAt={assignment.assigned_at}
            urgency={urgencyText(request.urgency, request.scheduled_for)}
            fee={fee}
          />
        </li>
      </ul>
    </div>
  );
}

/** Ligne repliable de la mission : titre, aperçu d'une ligne, chevron ; le contenu se déplie dessous. */
function Fold({ title, detail, children }: { title: string; detail?: string | null; children: ReactNode }) {
  return (
    <li>
      <details className="group">
        <summary className="flex min-h-14 cursor-pointer list-none items-center gap-4 py-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-2 [&::-webkit-details-marker]:hidden">
          <span className="min-w-0 flex-1">
            <span className="block font-medium">{title}</span>
            {detail ? <span className="block truncate text-sm text-muted-foreground">{detail}</span> : null}
          </span>
          <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="flex flex-col gap-4 pb-5 sm:px-2">{children}</div>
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
        liveId={assignmentId}
        send={sendMissionMessage.bind(null, assignmentId)}
        videoTarget={{ kind: "mission-messages", id: assignmentId }}
      />
    </li>
  );
}

/** Proposition acceptée, en tête de la mission (comme le devis et le compte rendu côté restaurateur). */
function ProposalSheet({ acceptedAt, urgency, fee }: { acceptedAt: string; urgency?: string; fee: string | null }) {
  return (
    <Sheet
      label="Proposition"
      title="Proposition acceptée"
      row={
        <span className="flex min-h-14 items-center gap-4 py-3">
          <Handshake aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1">
            <span className="block font-medium">Proposition acceptée</span>
            <span className="block text-sm text-muted-foreground">Le {dateTimeFormat.format(new Date(acceptedAt))}</span>
          </span>
          <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        </span>
      }
    >
      <dl className="flex flex-col gap-3">
        <div>
          <dt className="text-sm text-muted-foreground">Acceptée le</dt>
          <dd className="tabular-nums">{dateTimeFormat.format(new Date(acceptedAt))}</dd>
        </div>
        {urgency ? (
          <div>
            <dt className="text-sm text-muted-foreground">Urgence</dt>
            <dd>{urgency}</dd>
          </div>
        ) : null}
        {fee ? (
          <div>
            <dt className="text-sm text-muted-foreground">Déplacement perçu</dt>
            <dd className="font-heading text-xl font-semibold tabular-nums">{fee}</dd>
          </div>
        ) : null}
      </dl>
    </Sheet>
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
    <div className="flex flex-col gap-4 sm:gap-6">
      <div className="flex flex-col gap-2 pb-2">
        <div className="flex items-center gap-3">
          <EquipmentIcon name={summary.equipment_name} />
          <h1 className="text-3xl font-bold tracking-tight text-balance">{summary.equipment_name}</h1>
        </div>
        <p className="text-sm text-muted-foreground">
          Terminée le {dayFormat.format(new Date(summary.completed_at))}
        </p>
        <StatusPill tone="neutral">{OUTCOME_LABEL[summary.outcome]}</StatusPill>
        <div className="mt-2 flex flex-wrap gap-3">
          <Sheet
            label="Rapport"
            title="Rapport rapide"
            icon={<ClipboardList aria-hidden="true" />}
            disabled={!diagnosis}
            hint={diagnosis ? undefined : "aucun rapport"}
          >
            {diagnosis ? (
              <div className="flex flex-col gap-2">
                <p className="font-medium">{diagnosis.cause_identified ? "Cause identifiée" : "Cause non identifiée"}</p>
                <p className="whitespace-pre-line">{diagnosis.findings}</p>
              </div>
            ) : null}
          </Sheet>
          <Sheet
            label="Devis"
            icon={<ReceiptText aria-hidden="true" />}
            disabled={!quote}
            hint={quote ? undefined : "aucun devis"}
          >
            {quote ? (
              <div className="flex flex-col gap-4">
                <QuoteSummary quote={quote} />
                {downloadable(quote) ? <QuoteDownload assignmentId={assignmentId} /> : null}
              </div>
            ) : null}
          </Sheet>
          {intervention ? (
            <Sheet label="Compte rendu" title="Intervention" icon={<Wrench aria-hidden="true" />}>
              <InterventionReport intervention={intervention} photoHref={photoHref(assignmentId)} />
            </Sheet>
          ) : null}
        </div>
      </div>
      {review ? (
        <Panel id="avis" title="Avis du client" className="scroll-mt-24">
          <ReceivedReviewBlock review={review} />
        </Panel>
      ) : null}
      <ul className="divide-y divide-border border-y border-border">
        {conversation ? (
          <MissionConversationRow assignmentId={assignmentId} conversation={conversation} counterpart={place.name ?? "le restaurant"} />
        ) : (
          <li className="py-3">
            <ConversationUnavailable />
          </li>
        )}
        <li>
          <ProposalSheet
            acceptedAt={summary.assigned_at}
            fee={summary.technician_fee_cents !== null ? formatCents(summary.technician_fee_cents, "EUR") : null}
          />
        </li>
      </ul>
      <Panel id="place-title" title="Lieu">
        <address className="not-italic">
          {place.name ? <span className="block font-medium">{place.name}</span> : null}
          {establishmentKindLabel(place.kind) ? (
            <span className="block text-sm text-muted-foreground">{establishmentKindLabel(place.kind)}</span>
          ) : null}
          {place.address_line1 ? <span className="block">{place.address_line1}</span> : null}
          {place.address_line2 ? <span className="block">{place.address_line2}</span> : null}
          <span className="block">
            {place.postal_code} {place.city}
          </span>
        </address>
      </Panel>
      <Panel id="problem-title" title="Panne">
        <p className="whitespace-pre-line">{summary.description}</p>
      </Panel>
    </div>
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

export default function MissionPage({ params, searchParams }: PageProps<"/technicien/affectations/[id]">) {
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
        <div className="mt-4">
          <Suspense fallback={<MissionSkeleton />}>
            <Mission params={params} searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
