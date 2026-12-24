import { cn } from "cn";
import type { ReactNode } from "react";

// Badge de statut en pilule (kitchn-design, section 2) : gris par défaut ; seul un statut qui attend une action
// de la personne prend le cuivre (`action`). `done` : encre sur gris, pastille pleine ; `danger` : refus, annulation.
// 2026-12-18 : `action` devient une pilule pleine de la couleur d'accent, lisible dans toutes les palettes ; `done` passe
// en contour discret, pour se distinguer d'un statut en attente.
// `ink` : pilule pleine à l'encre (urgence normale d'une proposition, choix du propriétaire du 2026-12-10).
// `progress` : quelque chose avance sans vous (recherche, technicien en route) ; `success` : c'est réussi. En clair,
// mêmes gris que `neutral` et `done` ; en sombre (2026-12-24, demande du propriétaire : des touches de couleur), la
// pastille est bleue ou verte, et celle de `danger` rouge sur fond gris.

export type StatusTone = "neutral" | "action" | "progress" | "success" | "done" | "danger" | "ink";

const tones: Record<StatusTone, string> = {
  neutral: "bg-muted text-foreground",
  action: "bg-primary text-primary-foreground",
  progress: "bg-muted text-foreground dark:bg-cold/15",
  success: "border border-border bg-transparent text-muted-foreground dark:border-transparent dark:bg-success/15 dark:text-foreground",
  done: "border border-border bg-transparent text-muted-foreground",
  danger: "bg-destructive/10 text-destructive dark:bg-muted dark:text-foreground",
  ink: "bg-foreground text-background",
};

const dots: Record<StatusTone, string> = {
  neutral: "bg-muted-foreground",
  action: "bg-primary-foreground",
  progress: "bg-muted-foreground dark:bg-cold",
  success: "bg-muted-foreground dark:bg-success",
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
