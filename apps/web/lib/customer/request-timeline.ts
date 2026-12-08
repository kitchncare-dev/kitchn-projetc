// Suivi d'une demande (R03) : les étapes passées et l'étape en cours, mises bout à bout à partir de ce que
// l'API renvoie (fiche, historique des statuts, diagnostic, devis, intervention). Rien n'est décidé ici :
// chaque étape et son état viennent d'un champ ou d'un statut de l'API.

import { technicianName, type ServiceRequestDetail, type StatusHistoryEntry } from "@/lib/customer/request-detail";
import type { Intervention } from "@/lib/intervention";
import { formatCents, type Diagnosis, type Quote } from "@/lib/quote";
import type { TraceStatus } from "@/components/ui/trace";

export type TimelineStep = {
  key: string;
  title: string;
  /** Moment de l'étape ; `null` pour l'étape en cours qui n'a pas encore d'heure. */
  at: string | null;
  status: TraceStatus;
  details: string[];
};

/** Titre de l'étape pour chaque statut du devis. */
const QUOTE_STEP: Record<Quote["status"], string> = {
  SUBMITTED: "Devis reçu",
  ACCEPTED: "Devis accepté : réparation immédiate",
  TO_SCHEDULE: "Devis accepté, à planifier",
  SCHEDULED: "Intervention planifiée",
  REFUSED: "Devis refusé",
  EXPIRED: "Devis expiré",
  REOPENED: "Devis rouvert, nouvelle version attendue",
};

const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

export function requestTimeline({
  request,
  history,
  diagnosis,
  quote,
  intervention,
}: {
  request: ServiceRequestDetail;
  history: StatusHistoryEntry[] | null | undefined;
  diagnosis: Diagnosis | null | undefined;
  quote: Quote | null | undefined;
  intervention: Intervention | null | undefined;
}): TimelineStep[] {
  const currency = request.currency ?? "EUR";
  const steps: TimelineStep[] = [];
  const assignment = request.assignment;

  if (request.status === "DRAFT") {
    return [{ key: "draft", title: "Brouillon, pas encore envoyé", at: request.created_at, status: "neutral", details: [] }];
  }

  if (request.submitted_at) {
    steps.push({
      key: "submitted",
      title: "Demande envoyée",
      at: request.submitted_at,
      status: "done",
      details: [
        `Par ${request.created_by.first_name}`,
        ...(request.travel_fee_cents !== null ? [`Déplacement : ${formatCents(request.travel_fee_cents, currency)}`] : []),
      ],
    });
  }

  // Historique des statuts : relances, absence de technicien, annulation (le reste a sa propre étape, plus précise).
  for (const entry of history ?? []) {
    if (entry.to_status === "SUBMITTED" && entry.from_status && entry.from_status !== "DRAFT") {
      steps.push({ key: entry.id, title: "Recherche relancée", at: entry.occurred_at, status: "done", details: entry.reason ? [entry.reason] : [] });
    } else if (entry.to_status === "NO_TECHNICIAN") {
      steps.push({
        key: entry.id,
        title: "Aucun technicien disponible",
        at: entry.occurred_at,
        status: request.status === "NO_TECHNICIAN" ? "error" : "neutral",
        details: entry.reason ? [entry.reason] : [],
      });
    } else if (entry.to_status === "CANCELLED") {
      steps.push({ key: entry.id, title: "Demande annulée", at: entry.occurred_at, status: "neutral", details: entry.reason ? [entry.reason] : [] });
    }
  }
  if (request.status === "CANCELLED" && !steps.some((step) => step.title === "Demande annulée") && request.cancelled_at) {
    steps.push({
      key: "cancelled",
      title: "Demande annulée",
      at: request.cancelled_at,
      status: "neutral",
      details: request.cancel_reason ? [request.cancel_reason] : [],
    });
  }

  if (assignment) {
    steps.push({ key: "assigned", title: "Technicien trouvé", at: assignment.assigned_at, status: "done", details: [technicianName(assignment.technician)] });
    if (assignment.travel_started_at) {
      steps.push({
        key: "travel",
        title: "Technicien en route",
        at: assignment.travel_started_at,
        status: assignment.arrived_at || request.status !== "ASSIGNED" ? "done" : "running",
        details: [],
      });
    }
    if (assignment.arrived_at) {
      steps.push({ key: "arrived", title: "Arrivée sur place", at: assignment.arrived_at, status: "done", details: [] });
    }
  }

  if (diagnosis) {
    steps.push({
      key: "diagnosis",
      title: "Diagnostic envoyé",
      at: diagnosis.created_at,
      status: "done",
      details: [diagnosis.cause_identified ? "Cause identifiée" : "Cause non identifiée", diagnosis.findings],
    });
  }

  if (quote) {
    const awaiting = quote.status === "SUBMITTED" && quote.allowed_actions.includes("accept");
    const last = quote.history.at(-1);
    for (const entry of quote.history) {
      steps.push({
        key: entry.id,
        title: QUOTE_STEP[entry.to_status],
        at: entry.occurred_at,
        status: awaiting && entry === last ? "action" : "done",
        details: [
          ...(awaiting && entry === last ? ["Votre décision est attendue."] : []),
          ...(entry.reason ? [entry.reason] : []),
        ],
      });
    }
  }

  if (intervention) {
    steps.push({
      key: "started",
      title: "Intervention commencée",
      at: intervention.started_at,
      status: intervention.completed_at ? "done" : "running",
      details: [],
    });
    if (intervention.completed_at) {
      steps.push({
        key: "completed",
        title: "Intervention terminée",
        at: intervention.completed_at,
        status: "done",
        details: intervention.back_in_service === null ? [] : [intervention.back_in_service ? "Équipement remis en service" : "Équipement pas encore remis en service"],
      });
    }
  }

  steps.sort((a, b) => (a.at ?? "").localeCompare(b.at ?? ""));

  // Étape en cours sans heure, toujours en dernier.
  // Sans historique des statuts, l'état actuel reste visible.
  if (request.status === "NO_TECHNICIAN" && !steps.some((step) => step.title === "Aucun technicien disponible")) {
    steps.push({ key: "no-technician", title: "Aucun technicien disponible", at: null, status: "error", details: [] });
  }
  if (request.status === "SUBMITTED" && request.price_increase?.status !== "PROPOSED") {
    steps.push({
      key: "searching",
      title: "Recherche d'un technicien",
      at: null,
      status: "running",
      details: request.dispatch ? [`Réponses attendues jusqu'à ${timeFormat.format(new Date(request.dispatch.round_ends_at))}`] : [],
    });
  }
  if (request.price_increase?.status === "PROPOSED") {
    steps.push({
      key: "increase",
      title: "Nouveaux frais de déplacement proposés",
      at: null,
      status: "action",
      details: ["Votre décision est attendue."],
    });
  }
  if (request.status === "ASSIGNED" && assignment && !assignment.travel_started_at) {
    steps.push({ key: "waiting-travel", title: "Départ du technicien attendu", at: null, status: "running", details: [] });
  }

  return steps;
}
