"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowRight } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { CardList, cardClass } from "@/components/ui/card-list";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { isUpcoming } from "@/lib/technician/mission-step";
import {
  ASSIGNMENTS_BFF_PATH,
  assignmentsKey,
  dateTimeFormat,
  offersBffPath,
  offersKey,
  type AssignmentsPage,
  type OffersPage,
} from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

import { MissionCard } from "./affectations/missions-list";

// Accueil technicien (T00) : les missions acceptées, puis les interventions planifiées des jours à venir, puis les
// propositions en attente. Mêmes caches que les onglets Missions et Propositions (ADR 0013) : lisible hors ligne.

export function HomeBoard({
  ownerId,
  missions,
  offers,
}: {
  ownerId: string;
  missions: AssignmentsPage;
  offers: OffersPage | null;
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
  const upcoming = items
    .filter((assignment) => isUpcoming(assignment))
    .sort((a, b) => (a.service_request.scheduled_for ?? "").localeCompare(b.service_request.scheduled_for ?? ""));
  const current = items.filter((assignment) => !upcoming.includes(assignment));
  const pending = offersQuery.data?.total;

  return (
    <div className="flex flex-col gap-10">
      {offline || missionsQuery.isError ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : missions du{" "}
          {dateTimeFormat.format(new Date(missionsQuery.dataUpdatedAt))}.
        </p>
      ) : null}

      <section aria-labelledby="missions-en-cours" className="flex flex-col gap-4">
        <h2 id="missions-en-cours" className="text-xl font-semibold">
          Missions en cours
        </h2>
        {current.length > 0 ? (
          <CardList>
            {current.map((assignment) => (
              <MissionCard key={assignment.id} assignment={assignment} />
            ))}
          </CardList>
        ) : (
          <p className="max-w-prose text-muted-foreground">
            {upcoming.length > 0
              ? "Aucune mission à mener aujourd'hui."
              : "Aucune mission en cours. Les propositions que vous acceptez apparaissent ici."}
          </p>
        )}
      </section>

      {upcoming.length > 0 ? (
        <section aria-labelledby="interventions-planifiees" className="flex flex-col gap-4">
          <h2 id="interventions-planifiees" className="text-xl font-semibold">
            Interventions planifiées
          </h2>
          <CardList>
            {upcoming.map((assignment) => (
              <MissionCard key={assignment.id} assignment={assignment} />
            ))}
          </CardList>
        </section>
      ) : null}

      <section aria-labelledby="propositions" className={cn(cardClass, "flex flex-col gap-2")}>
        <h2 id="propositions" className="text-xl font-semibold">
          Propositions
        </h2>
        <p className="text-muted-foreground" role="status">
          {pending === undefined
            ? "Nombre de propositions indisponible pour le moment."
            : pending === 0
              ? "Aucune proposition en attente."
              : pending === 1
                ? "1 proposition attend votre réponse."
                : `${pending} propositions attendent votre réponse.`}
        </p>
        <Link
          href="/technicien/propositions"
          className={cn(
            buttonVariants({ variant: pending ? "default" : "outline", size: "touch" }),
            "mt-4 w-full justify-between px-5 sm:w-fit sm:gap-6",
          )}
        >
          Voir les propositions
          <ArrowRight aria-hidden="true" className="size-5" />
        </Link>
      </section>
    </div>
  );
}
