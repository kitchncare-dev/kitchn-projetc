import { cn } from "cn";
import type { ReactNode } from "react";

// Statut : un voyant et un texte (docs/web/identite-visuelle.md, section 7). Jamais d'aplat coloré, qu'on prendrait
// pour un bouton. Chaque sens a sa couleur ET sa forme : le voyant se lit aussi sans distinguer les couleurs.

export type StatusTone =
  /** En attente de quelqu'un d'autre (recherche d'un technicien). */
  | "wait"
  /** En cours (technicien trouvé, en route, sur place). */
  | "progress"
  /** À vous : une action de la personne est attendue. */
  | "todo"
  /** Terminé, accepté. */
  | "done"
  /** Annulé, refusé, urgent, en erreur. */
  | "problem"
  /** Inactif (brouillon, hors ligne). */
  | "off";

const COLOR: Record<StatusTone, string> = {
  wait: "text-warning",
  progress: "text-info",
  todo: "text-foreground",
  done: "text-success",
  problem: "text-destructive",
  off: "text-muted-foreground",
};

/** Le voyant seul, décoratif : le texte du statut est toujours écrit à côté. */
export function Lamp({ tone, className }: { tone: StatusTone; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 14 14" className={cn("size-3.5 shrink-0", COLOR[tone], className)}>
      {tone === "wait" ? <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="3" /> : null}
      {tone === "progress" ? (
        <>
          <circle cx="7" cy="7" r="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <circle cx="7" cy="7" r="3.5" fill="currentColor" />
        </>
      ) : null}
      {tone === "todo" ? (
        <rect x="1" y="1" width="12" height="12" rx="1.5" fill="var(--primary)" stroke="currentColor" strokeWidth="1.5" />
      ) : null}
      {tone === "done" ? (
        <>
          <circle cx="7" cy="7" r="7" fill="currentColor" />
          <path d="M3.8 7.2 6 9.4l4.2-4.6" fill="none" stroke="var(--background)" strokeWidth="1.75" />
        </>
      ) : null}
      {tone === "problem" ? (
        <>
          <path d="M7 0 14 7 7 14 0 7Z" fill="currentColor" />
          <path d="M7 3.6v4.2M7 9.2v1.6" fill="none" stroke="var(--background)" strokeWidth="1.6" />
        </>
      ) : null}
      {tone === "off" ? <circle cx="7" cy="7" r="5.75" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.4 2.2" /> : null}
    </svg>
  );
}

export function Status({ tone, children, className }: { tone: StatusTone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex max-w-full items-start gap-2 text-sm leading-snug", className)}>
      <span className="flex h-[1lh] items-center">
        <Lamp tone={tone} />
      </span>
      <span className={cn("min-w-0", tone === "todo" && "font-semibold", tone === "off" && "text-muted-foreground")}>{children}</span>
    </span>
  );
}

/** Urgence, à côté d'un titre ou dans une ligne : texte rouge et losange, seulement quand elle est réelle. */
export function Urgent({ children = "Urgente", className }: { children?: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-1.5 text-sm font-semibold text-destructive", className)}>
      <Lamp tone="problem" className="size-3" />
      {children}
    </span>
  );
}
