"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Wrench } from "lucide-react";

import { Countdown } from "@/app/(restaurateur)/demandes/[id]/countdown";
import { RequestRow, requestState } from "@/components/customer/request-row";
import { UpcomingSchedule } from "@/components/schedule/upcoming";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { RowChevron, RowList, RowMeta, RowTitle, rowLinkClass } from "@/components/ui/row-list";
import { requestsBffPath, requestsKey, type RequestsPage, type ServiceRequestSummary } from "@/lib/customer/requests";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { dateTimeFormat, formatCents } from "@/lib/quote";
import type { SchedulePage } from "@/lib/schedule/types";

// Accueil du restaurateur (R00). Le fronton répond à « est-ce qu'on attend quelque chose de moi ? » : une décision en
// attente (devis, hausse des frais, relance) prend le titre et la touche ; sinon la touche sert à demander une
// intervention. Dessous, les demandes en cours, puis les rendez-vous. Même cache que « Demandes » (ADR 0013).

/** Devis qui attend un choix : lu sur les demandes en cours, jamais calculé ici. */
export type PendingQuote = {
  requestId: string;
  kind: "decide" | "slot";
  totalCents: number;
  currency: string;
  deadline: string | null;
};

/** Relecture tant qu'une demande est en recherche, comme la liste R01. */
const LIVE_EVERY_MS = 10_000;
const SHOWN = 6;

export function HomeBoard({
  day,
  organizationId,
  ownerId,
  canCreate,
  requests,
  quotes,
  schedule,
}: {
  day: string;
  organizationId: string;
  ownerId: string;
  canCreate: boolean;
  requests: RequestsPage | null;
  quotes: PendingQuote[];
  schedule: SchedulePage | null;
}) {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: requestsKey(organizationId, "en-cours", 1),
    queryFn: ({ signal }) => bffGet<RequestsPage>(requestsBffPath("en-cours", 1), signal),
    initialData: requests ?? undefined,
    initialDataUpdatedAt: requests?.fetchedAt,
    enabled: requests !== null,
    refetchInterval: (current) =>
      current.state.data?.items.some((item) => item.status === "SUBMITTED") ? LIVE_EVERY_MS : false,
  });
  const { dataUpdatedAt } = query;
  useEffect(() => {
    if (requests && requests.fetchedAt > dataUpdatedAt)
      queryClient.setQueryData(requestsKey(organizationId, "en-cours", 1), requests, { updatedAt: requests.fetchedAt });
  }, [requests, dataUpdatedAt, queryClient, organizationId]);

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const quoteOf = (request: ServiceRequestSummary) => quotes.find((quote) => quote.requestId === request.id);
  const waiting = items.filter((item) => quoteOf(item) !== undefined || requestState(item).tone === "todo");
  const others = items.filter((item) => !waiting.includes(item)).slice(0, SHOWN);
  const showEstablishment = new Set(items.map((item) => item.establishment.id)).size > 1;
  const first = waiting[0];
  const firstQuote = first ? quoteOf(first) : undefined;

  const create = canCreate ? (
    <Link href="/demandes/nouvelle" className={buttonVariants({ variant: first ? "outline" : "default", size: "touch" })}>
      <Plus aria-hidden="true" />
      Demander une intervention
    </Link>
  ) : null;

  return (
    <>
      <Fronton
        eyebrow={<p className="first-letter:uppercase">{day}</p>}
        title={
          waiting.length > 1
            ? `${waiting.length} décisions vous attendent`
            : firstQuote
              ? firstQuote.kind === "decide"
                ? "Devis à décider"
                : "Créneau à choisir"
              : first
                ? "Une décision vous attend"
                : total > 0
                  ? `${total} demande${total > 1 ? "s" : ""} en cours`
                  : "Aucune demande en cours"
        }
        meta={
          first && waiting.length === 1 ? (
            <p>
              {first.equipment.display_name}
              {firstQuote ? ` · ${formatCents(firstQuote.totalCents, firstQuote.currency)} TTC` : null}
              {firstQuote?.deadline ? (
                <>
                  {" · reste "}
                  <span className="font-semibold text-foreground">
                    <Countdown deadline={firstQuote.deadline} />
                  </span>
                </>
              ) : null}
            </p>
          ) : null
        }
        action={
          <>
            {first ? (
              <Link href={`/demandes/${encodeURIComponent(first.id)}`} className={buttonVariants({ size: "touch" })}>
                {firstQuote ? (firstQuote.kind === "decide" ? "Voir le devis" : "Choisir un créneau") : "Voir la demande"}
              </Link>
            ) : null}
            {create}
          </>
        }
      />
      <PageBody
        aside={
          requests ? <UpcomingSchedule side="customer" ownerId={ownerId} initial={schedule} /> : undefined
        }
      >
        {!canCreate ? (
          <p className="max-w-prose text-muted-foreground">
            Votre rôle ne permet pas d&apos;envoyer une demande. Demandez-le à un responsable de votre organisation.
          </p>
        ) : null}
        {requests ? (
          <section aria-labelledby="en-cours" className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="en-cours" className="text-xl font-bold">
                En cours
              </h2>
              <Link href="/demandes" className="inline-flex min-h-11 items-center text-sm text-anchor">
                Toutes les demandes
              </Link>
            </div>
            {offline || query.isError ? (
              <p className="text-sm text-muted-foreground" role="status">
                {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : demandes du{" "}
                {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
              </p>
            ) : null}
            {items.length > 0 ? (
              <RowList>
                {[...waiting, ...others].map((request) => {
                  const quote = quoteOf(request);
                  return (
                    <RequestRow
                      key={request.id}
                      request={request}
                      showEstablishment={showEstablishment}
                      state={
                        quote
                          ? { tone: "todo", label: quote.kind === "decide" ? "Devis à décider" : "Créneau à choisir" }
                          : undefined
                      }
                    />
                  );
                })}
              </RowList>
            ) : (
              <EmptyState title="Tout est calme">
                Une panne, un entretien à prévoir ? Les frais de déplacement s&apos;affichent avant l&apos;envoi.
              </EmptyState>
            )}
          </section>
        ) : null}
        <RowList>
          <li>
            <Link href="/pieces" className={rowLinkClass}>
              <Wrench aria-hidden="true" className="mx-3 size-6 shrink-0 text-muted-foreground" />
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <RowTitle>Chercher une pièce détachée</RowTitle>
                <RowMeta>Chez les techniciens autour de vous</RowMeta>
              </span>
              <RowChevron />
            </Link>
          </li>
        </RowList>
      </PageBody>
    </>
  );
}
