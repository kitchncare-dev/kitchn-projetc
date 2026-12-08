import type { CSSProperties, ReactNode } from "react";
import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

// Fil d'étapes (« trace ») : une ligne par étape, icône à gauche, filet vertical qui relie les étapes.
// Une étape qui a des précisions se déplie (<details> natif : rendu serveur, clavier et lecteurs d'écran
// sans script). Les lignes apparaissent l'une après l'autre à l'ouverture de la page (coupé si le
// système demande moins de mouvement). Couleurs : uniquement les variables du thème.

export type TraceStatus = "done" | "running" | "action" | "error" | "neutral";

const ICON_TONE: Record<TraceStatus, string> = {
  done: "text-foreground",
  running: "text-muted-foreground",
  action: "text-primary",
  error: "text-destructive",
  neutral: "text-muted-foreground",
};

/** Liste des étapes. */
export function Trace({ className, children, label }: { className?: string; children: ReactNode; label?: string }) {
  return (
    <ol aria-label={label} className={cn("flex flex-col", className)}>
      {children}
    </ol>
  );
}

/** Une étape ; `index` décale son apparition, `last` retire le filet sous l'icône. */
export function TraceItem({ index = 0, last, children }: { index?: number; last?: boolean; children: ReactNode }) {
  return (
    <li
      className="relative motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-left-1 motion-safe:duration-500 motion-safe:fill-mode-both"
      style={{ animationDelay: `${index * 90}ms` } as CSSProperties}
    >
      {last ? null : <span aria-hidden="true" className="absolute top-9 bottom-1 left-2.5 w-px bg-border" />}
      {children}
    </li>
  );
}

/** Ligne d'une étape : icône, titre, heure. */
export function TraceLine({
  status = "done",
  className,
  children,
}: {
  status?: TraceStatus;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      data-status={status}
      className={cn("flex min-h-11 items-center gap-3 py-1.5", className)}
    >
      {children}
    </div>
  );
}

/** Icône de l'étape (lucide), colorée selon son état. */
export function TraceIcon({ status = "done", children }: { status?: TraceStatus; children: ReactNode }) {
  return (
    <span
      data-slot="trace-icon"
      className={cn(
        "relative grid size-5 shrink-0 place-items-center rounded-full bg-card [&_svg]:size-5",
        ICON_TONE[status],
      )}
    >
      {children}
    </span>
  );
}

export function TraceTitle({ status = "done", children }: { status?: TraceStatus; children: ReactNode }) {
  return (
    <span
      className={cn(
        "min-w-0 flex-1 font-medium",
        status === "action" && "text-primary",
        status === "error" && "text-destructive",
        status === "neutral" && "text-muted-foreground",
      )}
    >
      {children}
    </span>
  );
}

/** Heure ou date de l'étape, à droite. */
export function TraceMeta({ children }: { children: ReactNode }) {
  return <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{children}</span>;
}

/** Étape dépliable : le titre devient le bouton, les précisions s'affichent dessous. */
export function TraceCollapsible({ open, children }: { open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className="group/trace">
      {children}
    </details>
  );
}

export function TraceCollapsibleTrigger({ children }: { children: ReactNode }) {
  return (
    <summary className="-mx-2 flex cursor-pointer list-none items-center gap-1 rounded-xl px-2 transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none [&::-webkit-details-marker]:hidden">
      <div className="min-w-0 flex-1">{children}</div>
      <ChevronDown
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground transition-transform duration-200 group-open/trace:rotate-180"
      />
    </summary>
  );
}

export function TraceCollapsibleContent({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 pb-3 pl-8 text-sm text-muted-foreground motion-safe:group-open/trace:animate-in motion-safe:group-open/trace:fade-in motion-safe:group-open/trace:slide-in-from-top-1",
        className,
      )}
    >
      {children}
    </div>
  );
}
