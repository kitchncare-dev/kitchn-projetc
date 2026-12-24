"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, Navigation, Wrench } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { RowChevron, RowList, RowMeta, RowTitle, rowLinkClass } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { addressDirectionsHref } from "@/lib/maps/directions";
import { byProgress, isUpcoming, missionStep } from "@/lib/technician/mission-step";
import {
  ASSIGNMENTS_BFF_PATH,
  assignmentsKey,
  dateTimeFormat,
  equipmentName,
  offersBffPath,
  offersKey,
  placeAddress,
  type AssignmentsPage,
  type OffersPage,
} from "@/lib/technician/offers";

import { UpcomingSchedule } from "@/components/schedule/upcoming";
import type { SchedulePage } from "@/lib/schedule/types";

import { MissionRow, missionPlace } from "./affectations/mission-row";

// Accueil technicien (T00) : le fronton porte la mission la plus engagée et le geste qui suit (l'ouvrir, y aller) ; sans
// mission, les propositions qui attendent une réponse. Dessous, les missions du jour, puis les rendez-vous à venir.
// Mêmes caches que les onglets Missions et Propositions (ADR 0013) : lisible hors ligne.

export function HomeBoard({
  day,
  ownerId,
  missions,
  offers,
  schedule,
}: {
  day: string;
  ownerId: string;
  missions: AssignmentsPage;
  offers: OffersPage | null;
  schedule: SchedulePage | null;
}) {
  const offline = useIsOffline();
  const queryClient = useQueryClient();
  const missionsQuery = useQuery({
    queryKey: assignmentsKey(ownerId),
    queryFn: ({ signal }) => bffGet<AssignmentsPage>(ASSIGNMENTS_BFF_PATH, signal),
    initialData: missions,
    initialDataUpdatedAt: missions.fetchedAt,
  });
  const offersQuery = useQuery({
    queryKey: offersKey(ownerId, "PENDING", 1),
    queryFn: ({ signal }) => bffGet<OffersPage>(offersBffPath("PENDING", 1), signal),
    initialData: offers ?? undefined,
    initialDataUpdatedAt: offers?.fetchedAt,
  });

  // Le cache de l'appareil l'emporte sur initialData : la copie du serveur, plus récente (mission acceptée à
  // l'instant), le remplace aussitôt, sans attendre la prochaine relecture.
  const missionsUpdatedAt = missionsQuery.dataUpdatedAt;
  const offersUpdatedAt = offersQuery.dataUpdatedAt;
  useEffect(() => {
    if (missions.fetchedAt > missionsUpdatedAt)
      queryClient.setQueryData(assignmentsKey(ownerId), missions, { updatedAt: missions.fetchedAt });
  }, [missions, missionsUpdatedAt, queryClient, ownerId]);
  useEffect(() => {
    if (offers && offers.fetchedAt > offersUpdatedAt)
      queryClient.setQueryData(offersKey(ownerId, "PENDING", 1), offers, { updatedAt: offers.fetchedAt });
  }, [offers, offersUpdatedAt, queryClient, ownerId]);

  const items = missionsQuery.data.items.filter((assignment) => assignment.status === "ACTIVE");
  // Les interventions planifiées des jours suivants sont dans « À venir » (planning), pas dans les missions du jour
  const upcoming = items.filter((assignment) => isUpcoming(assignment));
  const current = items.filter((assignment) => !upcoming.includes(assignment)).sort(byProgress);
  const pending = offersQuery.data?.total;
  const lead = current[0];
  const step = lead ? missionStep(lead) : null;
  const address = lead ? placeAddress(lead.service_request.place) : "";
  const onSite = lead?.service_request.status === "IN_PROGRESS" || lead?.arrival.status === "CONFIRMED";
  // Titre de contexte plutôt que « Bonjour, prénom » : il dit d'emblée ce qui attend le technicien, et suit le cache.
  const title = lead
    ? equipmentName(lead.service_request.equipment)
    : pending
      ? `${pending} proposition${pending > 1 ? "s" : ""} en attente`
      : "Aucune mission en cours";

  return (
    <>
      <Fronton
        eyebrow={
          <p className="first-letter:uppercase">
            {day}
            {current.length > 1 ? ` · ${current.length} missions en cours` : ""}
          </p>
        }
        title={title}
        meta={lead ? <p>{missionPlace(lead)}</p> : pending ? <p>Le premier technicien qui accepte obtient la demande.</p> : null}
        status={
          step ? (
            <Status tone={step.tone} className="text-base">
              {step.label}
            </Status>
          ) : null
        }
        action={
          lead ? (
            <>
              <Link href={`/technicien/affectations/${encodeURIComponent(lead.id)}`} className={buttonVariants({ size: "touch" })}>
                Ouvrir la mission
              </Link>
              {address && !onSite ? (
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
            </>
          ) : (
            <Link
              href="/technicien/propositions"
              className={buttonVariants({ variant: pending ? "default" : "outline", size: "touch" })}
            >
              Voir les propositions
            </Link>
          )
        }
      />
      <PageBody aside={<UpcomingSchedule side="technician" ownerId={ownerId} initial={schedule} />}>
        <section aria-labelledby="missions-en-cours" className="flex flex-col gap-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="missions-en-cours" className="text-xl font-bold">
              Missions en cours
            </h2>
            <Link href="/technicien/affectations" className="inline-flex min-h-11 items-center text-sm text-anchor">
              Toutes les missions
            </Link>
          </div>
          {offline || missionsQuery.isError ? (
            <p className="text-sm text-muted-foreground" role="status">
              {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : missions du{" "}
              {dateTimeFormat.format(new Date(missionsQuery.dataUpdatedAt))}.
            </p>
          ) : null}
          {current.length > 0 ? (
            <RowList>
              {current.map((assignment) => (
                <MissionRow key={assignment.id} assignment={assignment} />
              ))}
            </RowList>
          ) : (
            <EmptyState title={upcoming.length > 0 ? "Rien à mener aujourd'hui" : "Pas de mission pour le moment"}>
              {upcoming.length > 0
                ? "Vos prochains rendez-vous sont dans « À venir »."
                : "Les propositions que vous acceptez apparaissent ici."}
            </EmptyState>
          )}
        </section>

        <RowList>
          {lead || !pending ? (
            <li>
              <Link href="/technicien/propositions" className={rowLinkClass}>
                <Inbox aria-hidden="true" className="mx-3 size-6 shrink-0 text-muted-foreground" />
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <RowTitle>Propositions</RowTitle>
                  {pending ? (
                    <Status tone="todo">
                      {pending === 1 ? "1 attend votre réponse" : `${pending} attendent votre réponse`}
                    </Status>
                  ) : (
                    <RowMeta>{pending === undefined ? "Nombre indisponible pour le moment" : "Aucune en attente"}</RowMeta>
                  )}
                </span>
                <RowChevron />
              </Link>
            </li>
          ) : null}
          <li>
            <Link href="/technicien/pieces" className={rowLinkClass}>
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
