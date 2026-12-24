"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { equipmentName, urgencyText, type EquipmentSnapshot } from "@/lib/technician/offers";
import type { TeamAssignment, TeamTechnicianRef } from "@/lib/technician/team";
import { reassignMission } from "@/lib/technician/team-actions";
import { CHOSEN } from "@/components/technician/team-offers";
import { TeamUnavailable } from "@/components/technician/team-unavailable";

// Missions en cours de l'équipe (R14), vues par son responsable. Avant le départ du technicien, la mission peut être
// confiée à un collègue qui a reçu la demande : le client et les deux techniciens sont prévenus, donc confirmé en
// ligne (ADR 0013). Le responsable ne fait pas les gestes du technicien (départ, arrivée, devis).

const name = (person: TeamTechnicianRef) => `${person.first_name} ${person.last_name}`;

function stage(assignment: TeamAssignment): string {
  if (assignment.arrival.status === "CONFIRMED") return "Sur place";
  if (assignment.travel_started_at) return "En route";
  return "Pas encore parti";
}

function TeamMissionRow({ assignment }: { assignment: TeamAssignment }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<TeamTechnicianRef | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const request = assignment.service_request;
  const candidates = assignment.reassign_candidates;

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <EquipmentIcon name={equipmentName(request.equipment as EquipmentSnapshot)} />
          <div className="min-w-0">
            <p className="font-medium">{equipmentName(request.equipment as EquipmentSnapshot)}</p>
            <p className="text-sm text-muted-foreground">
              {[urgencyText(request.urgency, request.scheduled_for), request.place.city].filter(Boolean).join(" · ")}
            </p>
            <p className="text-sm">
              {name(assignment.technician)} · {stage(assignment)}
            </p>
          </div>
        </div>
        <StatusPill tone={assignment.travel_started_at ? "ink" : "progress"}>{stage(assignment)}</StatusPill>
      </div>
      {candidates.length > 0 && !open ? (
        <Button variant="secondary" className="self-start" isDisabled={offline} onPress={() => setOpen(true)}>
          Réaffecter
        </Button>
      ) : null}
      {open ? (
        <div className="flex flex-col gap-3 rounded-xl border border-border p-4">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1 text-sm text-muted-foreground">
              Confier la mission à un collègue qui a reçu la demande
            </legend>
            <div className="flex flex-wrap gap-3">
              {candidates.map((candidate) => (
                <Button
                  key={candidate.technician_profile_id}
                  variant={target?.technician_profile_id === candidate.technician_profile_id ? "ghost" : "secondary"}
                  className={target?.technician_profile_id === candidate.technician_profile_id ? CHOSEN : undefined}
                  aria-pressed={target?.technician_profile_id === candidate.technician_profile_id}
                  isDisabled={pending || !candidate.online}
                  onPress={() => {
                    setMessage(null);
                    setTarget(candidate);
                  }}
                >
                  {name(candidate)}
                  {candidate.online ? null : <span className="font-normal"> · hors ligne</span>}
                </Button>
              ))}
            </div>
          </fieldset>
          {target ? (
            <p>
              {target.first_name} reprend la mission avec le même prix et le même code d&apos;arrivée ; {assignment.technician.first_name}{" "}
              et le client sont prévenus.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            {target ? (
              <Button
                isDisabled={offline || pending}
                isPending={pending}
                onPress={() =>
                  startTransition(async () => {
                    const result = await reassignMission(assignment.id, target.technician_profile_id);
                    if (!result.ok) {
                      setMessage(result.message);
                      if (result.kind === "conflict") router.refresh();
                      return;
                    }
                    toast({ title: `Mission confiée à ${target.first_name}` });
                    setOpen(false);
                    setTarget(null);
                    router.refresh();
                  })
                }
              >
                Confier à {target.first_name}
              </Button>
            ) : null}
            <Button
              variant="ghost"
              isDisabled={pending}
              onPress={() => {
                setOpen(false);
                setTarget(null);
              }}
            >
              Annuler
            </Button>
          </div>
        </div>
      ) : null}
      <ActionNotes offline={offline} what="réaffecter une mission" message={message} />
    </li>
  );
}

export function TeamMissions({ items }: { items: TeamAssignment[] | null }) {
  return (
    <Panel
      id="team-missions-title"
      title="Missions de l'équipe"
      description="Une mission peut changer de technicien tant qu'il n'est pas parti."
    >
      {items === null ? (
        <TeamUnavailable what="Les missions de l'équipe" />
      ) : items.length === 0 ? (
        <p className="text-muted-foreground">Aucune mission en cours dans l&apos;équipe.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {items.map((assignment) => (
            <TeamMissionRow key={assignment.id} assignment={assignment} />
          ))}
        </ul>
      )}
    </Panel>
  );
}
