"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { ChoiceCard, choiceListClass } from "@/components/ui/choice-card";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { Panel } from "@/components/ui/panel";
import { RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status, type StatusTone } from "@/components/ui/status";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { equipmentName, urgencyText, type EquipmentSnapshot } from "@/lib/technician/offers";
import type { TeamAssignment, TeamTechnicianRef } from "@/lib/technician/team";
import { reassignMission } from "@/lib/technician/team-actions";
import { TeamUnavailable } from "@/components/technician/team-unavailable";

// Missions en cours de l'équipe (R14), vues par son responsable. Avant le départ du technicien, la mission peut être
// confiée à un collègue qui a reçu la demande : le client et les deux techniciens sont prévenus, donc confirmé en
// ligne (ADR 0013). Le responsable ne fait pas les gestes du technicien (départ, arrivée, devis).

const name = (person: TeamTechnicianRef) => `${person.first_name} ${person.last_name}`;

function stage(assignment: TeamAssignment): { label: string; tone: StatusTone } {
  if (assignment.arrival.status === "CONFIRMED") return { label: "Sur place", tone: "progress" };
  if (assignment.travel_started_at) return { label: "En route", tone: "progress" };
  return { label: "Pas encore parti", tone: "wait" };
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
  const equipment = equipmentName(request.equipment as EquipmentSnapshot);
  const state = stage(assignment);

  return (
    <li className="flex flex-col gap-4 py-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <EquipmentIcon name={equipment} />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <RowTitle>{equipment}</RowTitle>
            <Status tone={state.tone}>
              {name(assignment.technician)} · {state.label}
            </Status>
            <RowMeta>{[urgencyText(request.urgency, request.scheduled_for), request.place.city].filter(Boolean).join(" · ")}</RowMeta>
          </div>
        </div>
        {candidates.length > 0 && !open ? (
          <Button variant="secondary" className="self-start" isDisabled={offline} onPress={() => setOpen(true)}>
            Réaffecter
          </Button>
        ) : null}
      </div>
      {open ? (
        <div className="flex max-w-xl flex-col gap-4">
          <fieldset>
            <legend className="mb-2 text-sm font-medium">Confier la mission à un collègue qui a reçu la demande</legend>
            <div className={choiceListClass}>
              {candidates.map((candidate) => (
                <ChoiceCard
                  key={candidate.technician_profile_id}
                  name={`reaffecter-${assignment.id}`}
                  value={candidate.technician_profile_id}
                  checked={target?.technician_profile_id === candidate.technician_profile_id}
                  disabled={pending || !candidate.online}
                  onChange={() => {
                    setMessage(null);
                    setTarget(candidate);
                  }}
                >
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="font-medium">{name(candidate)}</span>
                    {candidate.online ? null : <span className="text-sm">hors ligne</span>}
                  </span>
                </ChoiceCard>
              ))}
            </div>
          </fieldset>
          {target ? (
            <p className="text-sm">
              {target.first_name} reprend la mission avec le même prix et le même code d&apos;arrivée ; {assignment.technician.first_name}{" "}
              et le client sont prévenus.
            </p>
          ) : null}
          <div className="flex flex-col gap-3 sm:flex-row">
            {target ? (
              <Button
                size="touch"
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
              variant="outline"
              size="touch"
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
