"use client";

import { useEffect, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { CardLink, CardList, CardMeta, CardTitle } from "@/components/ui/card-list";
import { StatusPill } from "@/components/ui/status-pill";
import {
  ONGOING_BFF_PATH,
  STEP_LABEL,
  ongoingKey,
  type OngoingIntervention,
  type OngoingPage,
} from "@/lib/customer/ongoing";
import { technicianName } from "@/lib/customer/request-detail";
import { bffGet } from "@/lib/offline/bff";
import { useLiveInterval } from "@/lib/offline/live";
import { usePreloadedLink } from "@/lib/offline/preload";
import { useIsOffline } from "@/lib/offline/connection";
import { dateTimeFormat } from "@/lib/quote";
import { dayKey } from "@/lib/schedule/types";

// Accueil (R00) : interventions acceptées et pas terminées, avec leur étape. Rien n'est affiché s'il n'y en a pas.
// Relu toutes les 30 s pendant une intervention, toutes les minutes sinon ; jamais onglet masqué ou hors ligne.

const ACTIVE_MS = 30_000;
const IDLE_MS = 60_000;

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** Heure à venir : arrivée prévue ou fin du délai de choix ; une heure passée n'est plus une information. */
function moment(item: OngoingIntervention, readAt: number): string | null {
  const future = (iso: string | null) => {
    if (!iso || Date.parse(iso) <= readAt) return null;
    const today = dayKey(iso) === dayKey(new Date(readAt));
    return (today ? timeFormat : dateTimeFormat).format(new Date(iso));
  };
  const arrival = future(item.expected_arrival_at);
  if (arrival) return `Arrivée prévue vers ${arrival}`;
  const deadline = item.action_required ? future(item.deadline) : null;
  return deadline ? `À choisir avant ${deadline}` : null;
}

export function OngoingInterventions({ ownerId, initial }: { ownerId: string; initial: OngoingPage | null }) {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const every = useLiveInterval();
  const query = useQuery({
    queryKey: ongoingKey(ownerId),
    queryFn: ({ signal }) => bffGet<OngoingPage>(ONGOING_BFF_PATH, signal),
    initialData: initial ?? undefined,
    initialDataUpdatedAt: initial?.fetchedAt,
    refetchInterval: ({ state }) => every(state.data?.items.length ? ACTIVE_MS : IDLE_MS),
  });
  // La lecture du serveur, si elle est plus récente, remplace aussitôt celle gardée sur l'appareil
  const updatedAt = query.dataUpdatedAt;
  useEffect(() => {
    if (initial && initial.fetchedAt > updatedAt)
      queryClient.setQueryData(ongoingKey(ownerId), initial, { updatedAt: initial.fetchedAt });
  }, [initial, updatedAt, queryClient, ownerId]);

  const items = query.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="en-cours" className="mt-10 flex flex-col gap-4">
      <h2 id="en-cours" className="text-xl font-semibold">
        {items.length > 1 ? "Interventions en cours" : "Intervention en cours"}
      </h2>
      {offline || query.isError ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : situation du{" "}
          {dateTimeFormat.format(new Date(updatedAt))}.
        </p>
      ) : null}
      <CardList>
        {items.map((item) => {
          const when = moment(item, updatedAt);
          return (
            <OngoingRow key={item.service_request_id} item={item}>
              <StatusPill tone={item.action_required ? "action" : "progress"}>{STEP_LABEL[item.step]}</StatusPill>
              <CardTitle>{item.equipment_name}</CardTitle>
              {when ? <CardMeta className="font-medium text-foreground tabular-nums">{when}</CardMeta> : null}
              <CardMeta>
                {[technicianName(item.technician), item.establishment_name].filter(Boolean).join(" · ")}
              </CardMeta>
            </OngoingRow>
          );
        })}
      </CardList>
    </section>
  );
}

/** Le suivi de l'intervention est préchargé : il s'affiche au clic sans attendre (ADR 0027). */
function OngoingRow({ item, children }: { item: OngoingIntervention; children: ReactNode }) {
  const link = usePreloadedLink(`/demandes/${item.service_request_id}`, item.service_request_id, item);
  return (
    <li>
      <CardLink {...link}>{children}</CardLink>
    </li>
  );
}
