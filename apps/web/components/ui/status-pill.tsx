import { cn } from "cn";
import type { ReactNode } from "react";

// Badge de statut en pilule (kitchn-design, section 2) : gris par défaut ; seul un statut qui attend une action
// de la personne prend le cuivre (`action`). `done` : encre sur gris, pastille pleine ; `danger` : refus, annulation.
// 2026-12-18 : `action` devient une pilule pleine de la couleur d'accent, lisible dans toutes les palettes ; `done` passe
// en contour discret, pour se distinguer d'un statut en attente.
// `ink` : pilule pleine à l'encre (urgence normale d'une proposition, choix du propriétaire du 2026-12-10).
// Thème sombre (2026-12-18, demande du propriétaire : noir et blanc, peu de rouge et d'orange) : `danger` devient gris
// avec seulement la pastille rouge ; `action` est blanche, pastille cuivre (`brand`).

export type StatusTone = "neutral" | "action" | "done" | "danger" | "ink";

const tones: Record<StatusTone, string> = {
  neutral: "bg-muted text-foreground",
  action: "bg-primary text-primary-foreground",
  done: "border border-border bg-transparent text-muted-foreground",
  danger: "bg-destructive/10 text-destructive dark:bg-muted dark:text-foreground",
  ink: "bg-foreground text-background",
};

const dots: Record<StatusTone, string> = {
  neutral: "bg-muted-foreground",
  action: "bg-primary-foreground dark:bg-brand",
  done: "bg-muted-foreground",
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
