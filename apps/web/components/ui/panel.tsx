import { cn } from "cn";
import type { ReactNode } from "react";

import { Lamp } from "@/components/ui/status";

// Bloc titré d'une page. Par défaut, une section nue : le titre et l'espace suffisent.
// - `highlight` : une décision est attendue de la personne. Cerné à l'encre, voyant « à vous » devant le titre.
// - `document` : un bon qui passe de main en main (devis, compte rendu). Cerné, en-tête inox.
// Jamais de bloc cerné dans un bloc cerné.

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
  title: ReactNode;
  description?: ReactNode;
  /** Élément placé à droite du titre (statut, lien). */
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  tone?: "default" | "highlight" | "document";
}) {
  const framed = tone !== "default";
  return (
    <section
      aria-labelledby={id}
      className={cn("flex min-w-0 flex-col", framed ? "overflow-hidden rounded-xl border-[1.5px] border-foreground" : "gap-4", className)}
    >
      <div
        className={cn(
          "flex flex-wrap items-start justify-between gap-x-4 gap-y-2",
          framed && "px-4 pt-4 sm:px-5",
          tone === "document" && "border-b border-border bg-muted py-3",
        )}
      >
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id={id} className="flex items-center gap-2.5 text-xl font-bold">
            {tone === "highlight" ? <Lamp tone="todo" className="size-4" /> : null}
            {title}
          </h2>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action}
      </div>
      {framed ? <div className="flex min-w-0 flex-col gap-4 p-4 sm:px-5 sm:pb-5">{children}</div> : children}
    </section>
  );
}
