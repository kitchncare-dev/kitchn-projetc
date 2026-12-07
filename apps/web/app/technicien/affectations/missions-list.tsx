"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { missionStep } from "@/lib/technician/mission-step";
import {
  ASSIGNMENTS_BFF_PATH,
  assignmentsKey,
  dateTimeFormat,
  equipmentName,
  urgencyText,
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
        <div className="border-y border-border py-8">
          <h2 className="text-xl font-semibold">Aucune mission en cours</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Quand vous acceptez une proposition, elle devient une mission : adresse, contact sur place, départ et
            devis se gèrent ici.
          </p>
          <Link href="/technicien/propositions" className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}>
            Voir les propositions
          </Link>
        </div>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((assignment) => {
            const request = assignment.service_request;
            const step = missionStep(assignment);
            const where = [request.place.name, request.place.address_line1, request.place.city].filter(Boolean).join(", ");
            return (
              <li key={assignment.id}>
                <Link
                  href={`/technicien/affectations/${encodeURIComponent(assignment.id)}`}
                  className="flex items-center gap-3 rounded-md py-4 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-2"
                >
                  <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
                    <div className="min-w-0">
                      <p className="font-medium">{equipmentName(request.equipment)}</p>
                      <p className="text-sm text-muted-foreground">{where}</p>
                    </div>
                    <div className="flex flex-col gap-1 sm:items-end sm:text-right">
                      <p className={cn("text-sm font-medium", step.action && "text-primary")}>{step.label}</p>
                      <p className="text-sm text-muted-foreground">{urgencyText(request.urgency, request.scheduled_for)}</p>
                    </div>
                  </div>
                  <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
