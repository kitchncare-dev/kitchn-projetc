import { Ban, CircleAlert, CircleCheck, CircleX, LoaderCircle } from "lucide-react";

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

function StepIcon({ status }: { status: TraceStatus }) {
  if (status === "running") return <LoaderCircle className="motion-safe:animate-spin" />;
  if (status === "action") return <CircleAlert />;
  if (status === "error") return <CircleX />;
  if (status === "neutral") return <Ban />;
  return <CircleCheck />;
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
      <TraceIcon status={step.status}>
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

export function RequestTimeline({ steps }: { steps: TimelineStep[] }) {
  return (
    <Trace label="Étapes de la demande">
      {steps.map((step, index) => {
        const last = index === steps.length - 1;
        return (
          <TraceItem key={step.key} index={index} last={last}>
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
      })}
    </Trace>
  );
}
