import type { ReactNode } from "react";

import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { RowLink, RowTitle } from "@/components/ui/row-list";
import { Status, Urgent, type StatusTone } from "@/components/ui/status";
import { REQUEST_STATUS_LABEL, URGENCY_LABEL, type ServiceRequestSummary } from "@/lib/customer/requests";

// Une demande dans une liste (accueil R00, « Demandes » R01) : l'appareil d'abord, puis ce qui se passe. Même ligne
// partout, pour qu'on la reconnaisse. Le sens du voyant vient du statut et des actions permises par l'API.

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });
const shortDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const dayTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

export type RequestState = { tone: StatusTone; label: string };

/** Ce qu'on lit à côté du voyant. `todo` : la demande attend une décision de la personne. */
export function requestState(request: Pick<ServiceRequestSummary, "status" | "allowed_actions">): RequestState {
  if (request.allowed_actions.includes("accept_price_increase"))
    return { tone: "todo", label: "À décider : hausse des frais proposée" };
  if (request.status === "NO_TECHNICIAN" && request.allowed_actions.includes("relaunch"))
    return { tone: "todo", label: "Aucun technicien : à relancer" };
  const label = REQUEST_STATUS_LABEL[request.status] ?? request.status;
  switch (request.status) {
    case "SUBMITTED":
      return { tone: "wait", label };
    case "ASSIGNED":
    case "IN_PROGRESS":
      return { tone: "progress", label };
    case "COMPLETED":
      return { tone: "done", label };
    case "NO_TECHNICIAN":
      return { tone: "problem", label };
    default:
      return { tone: "off", label };
  }
}

export function RequestRow({
  request,
  showEstablishment,
  state,
  wide = false,
  children,
}: {
  request: ServiceRequestSummary;
  showEstablishment: boolean;
  /** Remplace l'état déduit de la demande (accueil : devis à décider). */
  state?: { tone: StatusTone; label: ReactNode };
  /** Liste sur toute la largeur de la page : colonnes sur ordinateur. */
  wide?: boolean;
  children?: ReactNode;
}) {
  const { tone, label } = state ?? requestState(request);
  const closedAt = request.closed_at ? new Date(request.closed_at) : null;
  const date = closedAt ?? new Date(request.submitted_at ?? request.created_at);
  const what = closedAt ? (request.status === "CANCELLED" ? "Annulée" : "Terminée") : request.submitted_at ? "Envoyée" : "Créée";
  const planned = request.urgency === "SCHEDULED" && request.scheduled_for ? new Date(request.scheduled_for) : null;
  const place = showEstablishment ? request.establishment.name : null;
  const when = planned && !closedAt ? `Prévue ${dayTimeFormat.format(planned)}` : null;
  return (
    <li>
      <RowLink href={`/demandes/${encodeURIComponent(request.id)}`} lead={<EquipmentIcon name={request.equipment.display_name} />}>
        <span className={wide ? "flex flex-col gap-1 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_7rem] lg:items-center lg:gap-6" : "flex flex-col gap-1"}>
          <span className="flex items-baseline justify-between gap-3">
            <RowTitle className="min-w-0">{request.equipment.display_name}</RowTitle>
            <time
              dateTime={date.toISOString()}
              title={`${what} le ${dateFormat.format(date)}`}
              className={wide ? "shrink-0 text-sm text-muted-foreground lg:hidden" : "shrink-0 text-sm text-muted-foreground"}
            >
              {shortDate.format(date)}
            </time>
          </span>
          <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <Status tone={tone}>{label}</Status>
            {request.urgency === "URGENT" && !closedAt ? <Urgent>{URGENCY_LABEL.URGENT}</Urgent> : null}
          </span>
          {wide ? (
            <span aria-hidden="true" className="hidden text-right text-sm text-muted-foreground lg:block">
              {shortDate.format(date)}
            </span>
          ) : null}
        </span>
        {place || when ? (
          <span className="text-sm text-muted-foreground">{[place, when].filter(Boolean).join(" · ")}</span>
        ) : null}
        {children}
      </RowLink>
    </li>
  );
}
