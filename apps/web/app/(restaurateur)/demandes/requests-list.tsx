"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CloudUpload, Star, Trash2 } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { toast } from "@/components/ui/toaster";
import { deleteRequest } from "@/lib/customer/request-actions";
import { CardLink, CardList, CardMeta, CardTitle, cardClass } from "@/components/ui/card-list";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { StatusPill, type StatusTone } from "@/components/ui/status-pill";
import { DRAFT_KIND } from "@/lib/customer/draft-outbox";
import {
  REQUESTS_KEY,
  REQUESTS_PAGE_SIZE,
  REQUEST_STATUS_LABEL,
  URGENCY_LABEL,
  requestsBffPath,
  requestsKey,
  type RequestsPage,
  type RequestsView,
  type ServiceRequestSummary,
  viewHref,
  withoutRequest,
} from "@/lib/customer/requests";
import { bffGet } from "@/lib/offline/bff";
import { usePreloadedLink } from "@/lib/offline/preload";
import { useLiveInterval } from "@/lib/offline/live";
import { useIsOffline } from "@/lib/offline/connection";
import { cn } from "@/lib/utils";

// Liste R01 branchée sur le cache client (ADR 0013) : premier affichage rendu par le serveur, puis cache
// persistant (lisible hors ligne), relu en arrière-plan. Les brouillons gardés sur l'appareil apparaissent en
// tête, « En attente d'envoi ».

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});
/** Relecture de la liste tant qu'une demande est en recherche (page visible seulement, comportement de React Query). */
const LIVE_EVERY_MS = 10_000;

const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

const EMPTY: Record<RequestsView, { title: string; text: string }> = {
  "en-cours": {
    title: "Aucune demande en cours",
    text: "Vos demandes envoyées apparaîtront ici, avec leur avancement : recherche d'un technicien, technicien trouvé, devis, intervention.",
  },
  cloturees: {
    title: "Aucune demande clôturée",
    text: "Les demandes terminées ou annulées apparaîtront ici, la plus récente en premier. Vous pourrez noter chaque intervention pendant une semaine.",
  },
  brouillons: {
    title: "Aucun brouillon",
    text: "Une demande commencée et pas encore envoyée apparaît ici : vous pourrez la reprendre plus tard.",
  },
};

export function RequestsList({
  organizationId,
  view,
  page,
  initial,
}: {
  organizationId: string;
  view: RequestsView;
  page: number;
  initial: RequestsPage;
}) {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const every = useLiveInterval();
  const query = useQuery({
    queryKey: requestsKey(organizationId, view, page),
    queryFn: ({ signal }) => bffGet<RequestsPage>(requestsBffPath(view, page), signal),
    initialData: initial,
    initialDataUpdatedAt: initial.fetchedAt,
    // Une demande en recherche change de statut d'elle-même : la liste est relue tant qu'il y en a une.
    refetchInterval: (current) =>
      current.state.data?.items.some((item) => item.status === "SUBMITTED") ? every(LIVE_EVERY_MS) : false,
  });
  // La copie la plus récente l'emporte : `initialData` ne sert que sans cache ; une copie du serveur plus récente
  // que le cache de l'appareil (demande supprimée, statut changé depuis) le remplace aussitôt.
  const { dataUpdatedAt } = query;
  useEffect(() => {
    if (initial.fetchedAt > dataUpdatedAt)
      queryClient.setQueryData(requestsKey(organizationId, view, page), initial, { updatedAt: initial.fetchedAt });
  }, [initial, dataUpdatedAt, queryClient, organizationId, view, page]);
  const queued = useOutbox().filter(
    (item) => item.kind === DRAFT_KIND && item.status !== "failed",
  );
  const { items, total, reviewable } = query.data;
  const pages = Math.max(1, Math.ceil(total / REQUESTS_PAGE_SIZE));
  const showQueued = page === 1 && view !== "cloturees" && queued.length > 0;
  const stale = offline || query.isError;

  return (
    <>
      {stale ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : liste du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}

      {showQueued ? (
        <section aria-labelledby="queued-title" className="flex flex-col gap-2">
          <h2 id="queued-title" className="text-lg font-semibold">
            En attente d&apos;envoi
          </h2>
          <CardList>
            {queued.map((item) => (
              <li key={item.id} className={cn(cardClass, "flex items-start gap-3 border-dashed")}>
                <CloudUpload aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="font-medium">{item.label}</p>
                  <p className="text-sm text-muted-foreground">
                    {item.status === "sending"
                      ? "Enregistrement en cours"
                      : "Brouillon gardé sur cet appareil : il sera enregistré au retour du réseau."}
                  </p>
                </div>
              </li>
            ))}
          </CardList>
        </section>
      ) : null}

      {items.length === 0 && !showQueued ? (
        <div className={cn(cardClass, "py-8 sm:p-8")}>
          <h2 className="text-xl font-semibold">{EMPTY[view].title}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">{EMPTY[view].text}</p>
        </div>
      ) : items.length > 0 ? (
        <>
          <p className="text-sm text-muted-foreground" aria-live="polite">
            {total} demande{total > 1 ? "s" : ""}
            {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
          </p>
          <CardList className="gap-2">
            {items.map((item) =>
              item.status === "DRAFT" && item.allowed_actions.includes("submit") ? (
                <DraftRow
                  key={item.id}
                  request={item}
                  offline={offline}
                  onDeleted={() => {
                    queryClient.setQueriesData<RequestsPage>({ queryKey: [REQUESTS_KEY] }, (current) =>
                      withoutRequest(current, item.id),
                    );
                    void query.refetch();
                  }}
                />
              ) : (
                <RequestRow
                  key={item.id}
                  request={item}
                  reviewDeadline={reviewable?.[item.id]}
                  showEstablishment={new Set(items.map((entry) => entry.establishment.id)).size > 1}
                />
              ),
            )}
          </CardList>
        </>
      ) : null}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link
              href={viewHref(view, page - 1)}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus récentes
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link
              href={viewHref(view, page + 1)}
              className={buttonVariants({ variant: "outline", size: "touch" })}
            >
              Plus anciennes
            </Link>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

/**
 * Couleur du statut selon la phase (audit du 2026-12-18) : à décider en accent plein, technicien trouvé ou sur place
 * à l'encre, terminée en contour discret, annulée ou sans technicien en rouge, recherche et brouillon en gris.
 */
function statusTone(request: ServiceRequestSummary, actionNeeded: boolean): StatusTone {
  if (actionNeeded) return "action";
  if (request.status === "COMPLETED") return "success";
  if (request.status === "NO_TECHNICIAN" || request.status === "CANCELLED") return "danger";
  if (request.status === "ASSIGNED" || request.status === "IN_PROGRESS") return "ink";
  if (request.status === "SUBMITTED") return "progress";
  return "neutral";
}

function RequestRow({
  request,
  showEstablishment,
  reviewDeadline,
}: {
  request: ServiceRequestSummary;
  showEstablishment: boolean;
  /** Fin du délai pour noter, si l'utilisateur peut encore noter cette demande (vue « Clôturées »). */
  reviewDeadline?: string;
}) {
  const urgency =
    request.urgency === "SCHEDULED" && request.scheduled_for
      ? `Planifiée le ${dateTimeFormat.format(new Date(request.scheduled_for))}`
      : URGENCY_LABEL[request.urgency];
  const decisionNeeded = request.allowed_actions.includes("accept_price_increase");
  const relaunchable = request.allowed_actions.includes("relaunch");
  const href = `/demandes/${encodeURIComponent(request.id)}`;
  // Intervention en cours : son suivi est préchargé (ADR 0027)
  const ongoing = request.status === "ASSIGNED" || request.status === "IN_PROGRESS";
  const link = usePreloadedLink(href, request.id, request, ongoing);
  const closedAt = request.closed_at ? new Date(request.closed_at) : null;
  const sentAt = closedAt ?? new Date(request.submitted_at ?? request.created_at);
  const date = closedAt
    ? `${request.status === "CANCELLED" ? "Annulée le" : "Terminée le"} ${dateFormat.format(closedAt)}`
    : `${request.submitted_at ? "Envoyée le" : "Créée le"} ${dateFormat.format(sentAt)}`;
  // Carte compacte : équipement et date sur une ligne, statut et urgence dessous ; l'établissement seulement s'il y en a plusieurs.
  const meta = [showEstablishment ? request.establishment.name : null, request.urgency === "URGENT" ? null : urgency]
    .filter(Boolean)
    .join(" · ");
  return (
    <li>
      <CardLink {...link} lead={<EquipmentIcon name={request.equipment.display_name} />}>
        <div className="flex items-baseline justify-between gap-3">
          <CardTitle className="min-w-0 truncate">{request.equipment.display_name}</CardTitle>
          <time dateTime={sentAt.toISOString()} title={date} className="shrink-0 text-sm text-muted-foreground tabular-nums">
            {shortDate.format(sentAt)}
          </time>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <StatusPill tone={statusTone(request, decisionNeeded)}>
            {REQUEST_STATUS_LABEL[request.status] ?? request.status}
          </StatusPill>
          {request.urgency === "URGENT" ? <StatusPill tone="danger">Urgente</StatusPill> : null}
          {meta ? <CardMeta className="min-w-0 truncate">{meta}</CardMeta> : null}
        </div>
        {decisionNeeded ? (
          <p className="flex items-center gap-2 text-sm font-medium text-brand">
            <CircleAlert aria-hidden="true" className="size-4 shrink-0" />
            Décision attendue : hausse des frais proposée
          </p>
        ) : null}
        {relaunchable && !decisionNeeded ? (
          <p className="text-sm font-medium text-brand">Relancer la recherche ou supprimer la demande</p>
        ) : null}
      </CardLink>
      {reviewDeadline ? (
        // Hors de la carte (pas de lien dans un lien) : ouvre le formulaire d'avis de la demande.
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 pt-2 pb-1">
          <Link
            href={`${href}#avis`}
            className={buttonVariants({ variant: "outline", className: "h-11 px-4" })}
            aria-label={`Noter l'intervention : ${request.equipment.display_name}`}
          >
            <Star aria-hidden="true" data-icon="inline-start" />
            Noter
          </Link>
          <span className="text-sm text-muted-foreground">
            Jusqu&apos;au {dateFormat.format(new Date(reviewDeadline))}
          </span>
        </div>
      ) : null}
    </li>
  );
}

/**
 * Brouillon : ligne compacte (une ligne, pas de carte haute). Le lien rouvre le formulaire de R02 ; l'icône
 * corbeille supprime le brouillon après une confirmation sur place (en ligne seulement, ADR 0013).
 */
function DraftRow({
  request,
  offline,
  onDeleted,
}: {
  request: ServiceRequestSummary;
  offline: boolean;
  onDeleted: () => void;
}) {
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const name = request.equipment.display_name;

  function remove() {
    setMessage(null);
    startTransition(async () => {
      const result = await deleteRequest(request.id);
      if (result.ok) {
        setGone(true);
        toast({ title: "Brouillon supprimé" });
        onDeleted();
        router.refresh();
        return;
      }
      setMessage(result.message);
    });
  }

  if (gone) return null;
  return (
    <li className={cn(cardClass, "flex flex-col gap-2 py-3")}>
      <div className="flex items-center gap-3">
        <EquipmentIcon name={name} className="text-muted-foreground" />
        <Link
          href={`/demandes/nouvelle?brouillon=${encodeURIComponent(request.id)}`}
          className="min-w-0 flex-1 rounded-md outline-offset-4"
        >
          <span className="block truncate font-medium">{name}</span>
          <span className="block truncate text-sm text-muted-foreground tabular-nums">
            Brouillon du {shortDate.format(new Date(request.created_at))} · {request.establishment.name}
          </span>
        </Link>
        {confirming ? null : (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 shrink-0"
            aria-label={`Supprimer le brouillon ${name}`}
            isDisabled={offline}
            onPress={() => setConfirming(true)}
          >
            <Trash2 aria-hidden="true" className="size-5" />
          </Button>
        )}
      </div>
      {confirming ? (
        <div className="flex flex-col gap-2 pl-15 sm:flex-row sm:items-center sm:gap-3">
          <p className="text-sm font-medium">Supprimer ce brouillon ?</p>
          <div className="flex gap-3">
            <Button
              variant="destructive"
              className="h-11 px-4"
              isDisabled={pending || offline}
              isPending={pending}
              onPress={remove}
            >
              {pending ? "Suppression…" : "Supprimer"}
            </Button>
            <Button variant="ghost" className="h-11 px-4" isDisabled={pending} onPress={() => setConfirming(false)}>
              Garder
            </Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p role="alert" className="pl-8 text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
    </li>
  );
}
