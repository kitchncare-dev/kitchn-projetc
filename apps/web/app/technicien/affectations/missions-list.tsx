"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { RowList } from "@/components/ui/row-list";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { byProgress } from "@/lib/technician/mission-step";
import {
  ASSIGNMENTS_BFF_PATH,
  assignmentsKey,
  dateTimeFormat,
  type AssignmentsPage,
} from "@/lib/technician/offers";

import { MissionRow } from "./mission-row";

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
        <EmptyState
          title="Aucune mission en cours"
          action={
            <Link href="/technicien/propositions" className={buttonVariants({ variant: "outline", size: "touch" })}>
              Voir les propositions
            </Link>
          }
        >
          Les propositions que vous acceptez apparaissent ici.
        </EmptyState>
      ) : (
        <RowList>
          {[...items].sort(byProgress).map((assignment) => (
            <MissionRow key={assignment.id} assignment={assignment} />
          ))}
        </RowList>
      )}
    </>
  );
}
