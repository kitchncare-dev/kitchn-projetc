import type { ReactNode } from "react";

import { Sheet } from "@/components/ui/sheet";
import { Lamp } from "@/components/ui/status";

// Les trois documents d'une intervention (diagnostic, devis, compte rendu), vus par le restaurateur (R03) et par le
// technicien (T13) : trois cases dans un seul cadre.

export const documentTilesClass =
  "grid grid-cols-3 divide-x-[1.5px] divide-foreground overflow-hidden rounded-xl border-[1.5px] border-foreground";

/** Un document : toujours visible, grisé tant qu'il n'existe pas. Il s'ouvre dans un panneau. */
export function DocumentTile({
  label,
  state,
  title,
  todo = false,
  icon,
  children,
}: {
  label: string;
  /** État affiché ; absent tant que le document n'existe pas. */
  state?: string;
  title?: string;
  todo?: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Sheet
      label={label}
      title={title ?? label}
      disabled={!state}
      hint={state ?? "pas encore envoyé"}
      triggerClassName="flex min-h-26 min-w-0 cursor-pointer flex-col items-start justify-between gap-3 p-3 text-left hover:bg-muted focus-visible:-outline-offset-3 data-disabled:cursor-not-allowed data-disabled:bg-muted data-disabled:text-muted-foreground sm:p-4"
      row={
        <>
          <span aria-hidden="true" className="[&_svg]:size-6">
            {icon}
          </span>
          <span className="flex min-w-0 flex-col gap-0.5">
            <span className="leading-tight font-semibold text-pretty">{label}</span>
            <span className="flex items-center gap-1.5 text-sm leading-tight text-muted-foreground">
              {todo ? <Lamp tone="todo" className="size-3" /> : null}
              {state ?? "Pas encore"}
            </span>
          </span>
        </>
      }
    >
      {children}
    </Sheet>
  );
}
