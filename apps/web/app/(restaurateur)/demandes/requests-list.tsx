"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useState, useTransition } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CloudUpload, Star, Trash2 } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import { RequestRow } from "@/components/customer/request-row";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { toast } from "@/components/ui/toaster";
import { deleteRequest } from "@/lib/customer/request-actions";
import { RowContent, RowList, RowMeta, RowTitle, rowClass, rowLinkClass } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { DRAFT_KIND } from "@/lib/customer/draft-outbox";
import {
  REQUESTS_KEY,
  REQUESTS_PAGE_SIZE,
  requestsBffPath,
  requestsKey,
  type RequestsPage,
  type RequestsView,
  type ServiceRequestSummary,
  viewHref,
  withoutRequest,
} from "@/lib/customer/requests";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { QUOTE_CHOICE_LABEL, type PendingQuote } from "@/lib/quote";
import { cn } from "@/lib/utils";

// Liste R01 branchée sur le cache client (ADR 0013) : premier affichage rendu par le serveur, puis cache
// persistant (lisible hors ligne), relu en arrière-plan. Les brouillons gardés sur l'appareil apparaissent en
// tête, « En attente d'envoi ».

const dayMonthFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", timeZone: "Europe/Paris" });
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
  quotes,
}: {
  organizationId: string;
  view: RequestsView;
  page: number;
  initial: RequestsPage;
  /** Devis qui attendent un choix : la demande le dit, comme sur l'accueil. */
  quotes: PendingQuote[];
}) {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: requestsKey(organizationId, view, page),
    queryFn: ({ signal }) => bffGet<RequestsPage>(requestsBffPath(view, page), signal),
    initialData: initial,
    initialDataUpdatedAt: initial.fetchedAt,
    // Une demande en recherche change de statut d'elle-même : la liste est relue tant qu'il y en a une.
    refetchInterval: (current) =>
      current.state.data?.items.some((item) => item.status === "SUBMITTED") ? LIVE_EVERY_MS : false,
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
  const showEstablishment = new Set(items.map((entry) => entry.establishment.id)).size > 1;
  const quoteState = (request: ServiceRequestSummary) => {
    const quote = quotes.find((entry) => entry.requestId === request.id);
    return quote && !request.closed_at ? { tone: "todo" as const, label: QUOTE_CHOICE_LABEL[quote.kind] } : undefined;
  };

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
          <h2 id="queued-title" className="text-lg font-bold">
            En attente d&apos;envoi
          </h2>
          <RowList>
            {queued.map((item) => (
              <li key={item.id} className={rowClass}>
                <CloudUpload aria-hidden="true" className="mx-3 size-6 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <RowTitle>{item.label}</RowTitle>
                  <RowMeta>
                    {item.status === "sending"
                      ? "Enregistrement en cours"
                      : "Brouillon gardé sur cet appareil : il sera enregistré au retour du réseau."}
                  </RowMeta>
                </div>
              </li>
            ))}
          </RowList>
        </section>
      ) : null}

      {items.length === 0 && !showQueued ? (
        <EmptyState title={EMPTY[view].title}>{EMPTY[view].text}</EmptyState>
      ) : items.length > 0 ? (
        <>
          <p className={cn("text-sm text-muted-foreground", pages === 1 && "sr-only")} aria-live="polite">
            {total} demande{total > 1 ? "s" : ""}
            {pages > 1 ? ` · page ${page} sur ${pages}` : ""}
          </p>
          <RowList>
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
                <Fragment key={item.id}>
                  <RequestRow request={item} showEstablishment={showEstablishment} state={quoteState(item)} wide />
                  {reviewable?.[item.id] ? <ReviewLink request={item} deadline={reviewable[item.id]} /> : null}
                </Fragment>
              ),
            )}
          </RowList>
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

/** Une demande clôturée qu'on peut encore noter : le bouton est sous la ligne (pas de lien dans un lien). */
function ReviewLink({ request, deadline }: { request: ServiceRequestSummary; deadline: string }) {
  return (
    <li className="!border-t-0 px-4 pb-4 pl-19 sm:px-3 sm:pl-19">
      <Link
        href={`/demandes/${encodeURIComponent(request.id)}#avis`}
        className={buttonVariants({ variant: "outline" })}
        aria-label={`Noter l'intervention : ${request.equipment.display_name}`}
      >
        <Star aria-hidden="true" />
        Noter avant le {dayMonthFormat.format(new Date(deadline))}
      </Link>
    </li>
  );
}

/**
 * Brouillon : la ligne rouvre le formulaire de R02 ; la corbeille supprime le brouillon après une confirmation sur
 * place (en ligne seulement, ADR 0013).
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
    <li>
      <div className="flex items-center gap-1 pr-2 sm:pr-0">
        <Link
          href={`/demandes/nouvelle?brouillon=${encodeURIComponent(request.id)}`}
          className={cn(rowLinkClass, "min-w-0 flex-1")}
        >
          <RowContent lead={<EquipmentIcon name={name} className="text-muted-foreground" />}>
            <RowTitle className="truncate">{name}</RowTitle>
            <Status tone="off">
              Brouillon du {shortDate.format(new Date(request.created_at))} · {request.establishment.name}
            </Status>
          </RowContent>
        </Link>
        {confirming ? null : (
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Supprimer le brouillon ${name}`}
            isDisabled={offline}
            onPress={() => setConfirming(true)}
          >
            <Trash2 aria-hidden="true" />
          </Button>
        )}
      </div>
      {confirming ? (
        <div className="flex flex-col gap-3 px-4 pb-4 sm:flex-row sm:items-center sm:px-3">
          <p className="font-semibold">Supprimer ce brouillon ?</p>
          <div className="flex gap-3">
            <Button variant="danger" isDisabled={pending || offline} isPending={pending} onPress={remove}>
              {pending ? "Suppression…" : "Supprimer"}
            </Button>
            <Button variant="ghost" isDisabled={pending} onPress={() => setConfirming(false)}>
              Garder
            </Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p role="alert" className="px-4 pb-4 text-sm font-medium text-destructive sm:px-3">
          {message}
        </p>
      ) : null}
    </li>
  );
}
