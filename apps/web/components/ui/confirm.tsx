import { cn } from "cn";
import type { ReactNode } from "react";

// Zone ouverte par un bouton, à sa place dans la page : confirmation en deux temps, ou petit formulaire. Fond inox,
// sans cadre : elle se distingue des blocs cernés, réservés à ce qui attend la personne.

export const insetClass = "flex flex-col gap-4 rounded-xl bg-muted p-4 sm:p-5";

export function Confirm({
  title,
  children,
  actions,
  role,
  className,
}: {
  title: ReactNode;
  children?: ReactNode;
  /** Le bouton qui confirme d'abord, puis celui qui renonce. */
  actions: ReactNode;
  role?: "alert";
  className?: string;
}) {
  return (
    <div role={role} className={cn(insetClass, "motion-safe:animate-in motion-safe:fade-in", className)}>
      <div className="flex max-w-prose flex-col gap-1">
        <p className="font-semibold">{title}</p>
        {children ? <div className="flex flex-col gap-2 text-sm">{children}</div> : null}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">{actions}</div>
    </div>
  );
}
