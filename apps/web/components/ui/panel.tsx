import { cn } from "cn";
import type { ReactNode } from "react";

// Bloc d'une page de détail (suivi d'une demande, mission, fiche) : section nette `rounded-xl`, titre bien
// au-dessus du contenu. Jamais de panneau dans un panneau ; à l'intérieur, les listes restent en lignes à filets.

export function Panel({
  id,
  title,
  description,
  action,
  children,
  className,
  tone = "default",
}: {
  id: string;
  title: string;
  description?: ReactNode;
  /** Élément placé à droite du titre (statut, lien). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** `highlight` : bloc qui attend une décision de la personne (filet cuivre). */
  tone?: "default" | "highlight";
}) {
  return (
    <section
      aria-labelledby={id}
      className={cn(
        "flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-6 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300",
        tone === "highlight" ? "border-primary/40" : "border-border",
        className,
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={id} className="text-xl font-semibold tracking-tight text-balance">
            {title}
          </h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
