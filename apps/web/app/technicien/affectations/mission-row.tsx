import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { RowLink, RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status, Urgent } from "@/components/ui/status";
import { missionStep } from "@/lib/technician/mission-step";
import { dateTimeFormat, equipmentName, type Assignment } from "@/lib/technician/offers";

// Une mission dans une liste (accueil T00, « Missions » T12) : l'appareil, l'étape, puis où aller. Même ligne partout.

export function missionPlace(assignment: Assignment): string {
  const { place } = assignment.service_request;
  return [place.name, place.address_line1, place.city].filter(Boolean).join(", ");
}

export function MissionRow({ assignment }: { assignment: Assignment }) {
  const request = assignment.service_request;
  const step = missionStep(assignment);
  const name = equipmentName(request.equipment);
  return (
    <li>
      <RowLink href={`/technicien/affectations/${encodeURIComponent(assignment.id)}`} lead={<EquipmentIcon name={name} />}>
        <RowTitle>{name}</RowTitle>
        <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <Status tone={step.tone}>{step.label}</Status>
          {request.urgency === "URGENT" ? <Urgent /> : null}
        </span>
        <RowMeta>{missionPlace(assignment)}</RowMeta>
        {request.urgency === "SCHEDULED" && request.scheduled_for ? (
          <RowMeta>Prévue le {dateTimeFormat.format(new Date(request.scheduled_for))}</RowMeta>
        ) : null}
      </RowLink>
    </li>
  );
}
