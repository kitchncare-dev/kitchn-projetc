"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MapPin } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { CardLink, CardList, CardMeta, CardTitle, cardClass } from "@/components/ui/card-list";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { StatusPill } from "@/components/ui/status-pill";
import { bffGet } from "@/lib/offline/bff";
import { usePreloadedLink } from "@/lib/offline/preload";
import { useIsOffline } from "@/lib/offline/connection";
import { missionStep } from "@/lib/technician/mission-step";
import {
  ASSIGNMENTS_BFF_PATH,
  assignmentsKey,
  dateTimeFormat,
  equipmentName,
  urgencyText,
  type Assignment,
  type AssignmentsPage,
} from "@/lib/technician/offers";
import { cn } from "@/lib/utils";

// T12 : missions en cours, branchées sur le cache client (ADR 0013) : l'adresse et le contact restent lisibles
// hors ligne, sur la route ou dans une cave sans réseau.

export function MissionsList({ ownerId, initial }: { ownerId: string; initial: AssignmentsPage }) {
  const offline = useIsOffline();
  const query = useQuery({
    queryKey: assignmentsKey(ownerId),
    queryFn: ({ signal }) => bffGet<AssignmentsPage>(ASSIGNMENTS_BFF_PATH, signal),
    initialData: initial,
    initialDataUpdatedAt: initial.fetchedAt,
  });
  // La copie du serveur, plus récente que celle de l'appareil (mission acceptée à l'instant), la remplace aussitôt.
  const queryClient = useQueryClient();
  const { dataUpdatedAt } = query;
  useEffect(() => {
    if (initial.fetchedAt > dataUpdatedAt)
      queryClient.setQueryData(assignmentsKey(ownerId), initial, { updatedAt: initial.fetchedAt });
  }, [initial, dataUpdatedAt, queryClient, ownerId]);
  const { items } = query.data;

  return (
    <>
      {offline || query.isError ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : liste du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt))}.
        </p>
      ) : null}
      {items.length === 0 ? (
        <div className={cn(cardClass, "py-8 sm:p-8")}>
          <h2 className="text-xl font-semibold">Aucune mission en cours</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Les propositions que vous acceptez apparaissent ici.
          </p>
          <Link href="/technicien/propositions" className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}>
            Voir les propositions
          </Link>
        </div>
      ) : (
        <CardList>
          {items.map((assignment) => (
            <MissionCard key={assignment.id} assignment={assignment} />
          ))}
        </CardList>
      )}
    </>
  );
}

/** Ligne d'une mission (étape, équipement, adresse, échéance), partagée avec l'accueil ; la mission est préchargée. */
export function MissionCard({ assignment }: { assignment: Assignment }) {
  const request = assignment.service_request;
  const step = missionStep(assignment);
  const where = [request.place.name, request.place.address_line1, request.place.city].filter(Boolean).join(", ");
  const link = usePreloadedLink(`/technicien/affectations/${encodeURIComponent(assignment.id)}`, assignment.id, assignment);
  return (
    <li>
      <CardLink
        {...link}
        lead={<EquipmentIcon name={equipmentName(request.equipment)} />}
      >
        <StatusPill tone={step.action ? "action" : "progress"}>{step.label}</StatusPill>
        <div className="flex flex-col gap-1">
          <CardTitle>{equipmentName(request.equipment)}</CardTitle>
          <CardMeta className="flex items-start gap-2">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            {where}
          </CardMeta>
        </div>
        <CardMeta>{urgencyText(request.urgency, request.scheduled_for)}</CardMeta>
      </CardLink>
    </li>
  );
}
