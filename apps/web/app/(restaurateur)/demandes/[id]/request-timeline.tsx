import { ChevronDown, LoaderCircle } from "lucide-react";

import { Lamp, type StatusTone } from "@/components/ui/status";
import {
  Trace,
  TraceCollapsible,
  TraceCollapsibleContent,
  TraceCollapsibleTrigger,
  TraceIcon,
  TraceItem,
  TraceLine,
  TraceMeta,
  TraceTitle,
  type TraceStatus,
} from "@/components/ui/trace";
import type { TimelineStep } from "@/lib/customer/request-timeline";

// R03 : fil des étapes de la demande (passées et en cours), construit par lib/customer/request-timeline.ts.

const stepFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

/** Mêmes voyants que les statuts ; seule l'étape en cours tourne. */
const STEP_LAMP: Record<Exclude<TraceStatus, "running">, StatusTone> = { done: "done", action: "todo", error: "problem", neutral: "off" };

function StepIcon({ status }: { status: TraceStatus }) {
  if (status === "running") return <LoaderCircle className="motion-safe:animate-spin" />;
  return <Lamp tone={STEP_LAMP[status]} />;
}

const STATUS_TEXT: Record<TraceStatus, string> = {
  done: "faite",
  running: "en cours",
  action: "votre décision est attendue",
  error: "échec",
  neutral: "",
};

function Line({ step }: { step: TimelineStep }) {
  return (
    <TraceLine status={step.status}>
      <TraceIcon>
        <StepIcon status={step.status} />
      </TraceIcon>
      {/* Mobile : l'heure sous le titre ; ordinateur : à droite. */}
      <span className="flex min-w-0 flex-1 flex-col sm:flex-row sm:items-center sm:gap-3">
        <TraceTitle status={step.status}>
          {step.title}
          {STATUS_TEXT[step.status] ? <span className="sr-only"> ({STATUS_TEXT[step.status]})</span> : null}
        </TraceTitle>
        {step.at ? (
          <TraceMeta>
            <time dateTime={step.at}>{stepFormat.format(new Date(step.at))}</time>
          </TraceMeta>
        ) : null}
      </span>
    </TraceLine>
  );
}

/** Étapes visibles d'emblée : les plus récentes ; les précédentes se déplient (audit mobile du 2026-12-18). */
const RECENT_STEPS = 3;

function Step({ step, index, last }: { step: TimelineStep; index: number; last: boolean }) {
  return (
    <TraceItem index={index} last={last}>
      {step.details.length > 0 ? (
        // L'étape qui attend une décision est dépliée d'office.
        <TraceCollapsible open={step.status === "action" ? true : undefined}>
          <TraceCollapsibleTrigger>
            <Line step={step} />
          </TraceCollapsibleTrigger>
          <TraceCollapsibleContent>
            {step.details.map((detail, position) => (
              <p key={position} className="whitespace-pre-line">
                {detail}
              </p>
            ))}
          </TraceCollapsibleContent>
        </TraceCollapsible>
      ) : (
        <Line step={step} />
      )}
    </TraceItem>
  );
}

export function RequestTimeline({ steps }: { steps: TimelineStep[] }) {
  const split = Math.max(0, steps.length - RECENT_STEPS);
  const earlier = steps.slice(0, split);
  const recent = steps.slice(split);
  return (
    <div className="flex flex-col">
      {earlier.length > 0 ? (
        <details className="group/earlier">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-md text-sm font-medium text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden">
            <ChevronDown aria-hidden="true" className="size-4 transition-transform duration-200 group-open/earlier:rotate-180" />
            <span className="group-open/earlier:hidden">
              Voir tout ({earlier.length} étape{earlier.length > 1 ? "s" : ""} précédente{earlier.length > 1 ? "s" : ""})
            </span>
            <span className="hidden group-open/earlier:inline">Masquer les étapes précédentes</span>
          </summary>
          <Trace label="Étapes précédentes de la demande">
            {earlier.map((step, index) => (
              <Step key={step.key} step={step} index={index} last={false} />
            ))}
          </Trace>
        </details>
      ) : null}
      <Trace label={earlier.length > 0 ? "Dernières étapes de la demande" : "Étapes de la demande"}>
        {recent.map((step, index) => (
          <Step key={step.key} step={step} index={index} last={index === recent.length - 1} />
        ))}
      </Trace>
    </div>
  );
}
