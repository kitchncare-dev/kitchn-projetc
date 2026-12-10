import { cn } from "cn";
import type { ReactNode } from "react";

// Badge de statut en pilule (kitchn-design, section 2) : gris par défaut ; seul un statut qui attend une action
// de la personne prend le cuivre (`action`). `done` : encre sur gris, pastille pleine ; `danger` : refus, annulation.
// `ink` : pilule pleine à l'encre (urgence normale d'une proposition, choix du propriétaire du 2026-12-10).

export type StatusTone = "neutral" | "action" | "done" | "danger" | "ink";

const tones: Record<StatusTone, string> = {
  neutral: "bg-muted text-foreground",
  action: "bg-accent text-primary",
  done: "bg-muted text-foreground",
  danger: "bg-destructive/10 text-destructive",
  ink: "bg-foreground text-background",
};

const dots: Record<StatusTone, string> = {
  neutral: "bg-muted-foreground",
  action: "bg-primary",
  done: "bg-foreground",
  danger: "bg-destructive",
  ink: "bg-background",
};

export function StatusPill({ tone = "neutral", children, className }: { tone?: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex w-fit max-w-full items-center gap-2 rounded-full px-3 py-1 text-sm leading-snug font-medium",
        tones[tone],
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", dots[tone])} />
      <span className="text-pretty">{children}</span>
    </span>
  );
}
