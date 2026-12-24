import { cn } from "cn";
import { useId, type ReactNode } from "react";

// Mise en page des formulaires (docs/web/identite-visuelle.md, section 7) : une question par bloc. Sur ordinateur, `split`
// place le titre à gauche et les champs à droite, pour lire la page comme un sommaire ; sur téléphone, tout s'empile.

export function FormSection({
  title,
  description,
  split = false,
  children,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  split?: boolean;
  children: ReactNode;
  className?: string;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={id}
      className={cn(
        "flex min-w-0 flex-col gap-4",
        split && "lg:grid lg:grid-cols-[17rem_minmax(0,36rem)] lg:gap-14 lg:border-t lg:border-border lg:pt-8 lg:first:border-t-0 lg:first:pt-0",
        className,
      )}
    >
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-xl font-bold">
          {title}
        </h2>
        {description ? <p className="max-w-prose text-sm text-muted-foreground">{description}</p> : null}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </div>
  );
}

/** Boutons au bas d'un formulaire : la touche d'abord. `split` : alignés sur les champs de `FormSection`. */
export function FormActions({ split = false, children }: { split?: boolean; children: ReactNode }) {
  return (
    <div className={cn("flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center", split && "lg:pl-82")}>{children}</div>
  );
}

/** Fichier choisi, avant l'envoi : une ligne et sa croix. */
export const fileRowClass =
  "flex min-h-12 items-center justify-between gap-3 rounded-xl bg-muted py-0.5 pr-0.5 pl-4 motion-safe:animate-in motion-safe:fade-in";

/** Libellé d'un champ fichier masqué (`peer sr-only`), habillé en bouton : il montre le focus du champ. */
export const fileLabelFocus =
  "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ring";
