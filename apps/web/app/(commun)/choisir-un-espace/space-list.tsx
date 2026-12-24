"use client";

import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";

import { RowChevron, RowList, RowMeta, RowTitle, rowLinkClass } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { useIsOffline } from "@/lib/offline/connection";
import { cn } from "@/lib/utils";

import { openSpace } from "./actions";

export type SpaceRow = {
  id: string;
  name: string;
  space: string;
  role: string;
  suspended: boolean;
  current: boolean;
};

/** Organisations de la personne, une par ligne. */
export function SpaceList({ rows, suite }: { rows: SpaceRow[]; suite: string }) {
  const offline = useIsOffline();
  const [opening, setOpening] = useState<string | null>(null);
  const [message, setMessage] = useState<{ id: string; text: string } | null>(null);
  const [, startTransition] = useTransition();

  function open(id: string) {
    setMessage(null);
    setOpening(id);
    startTransition(async () => {
      // En cas de succès, l'action redirige vers l'espace : seul un refus revient ici.
      const result = await openSpace(id, suite);
      setOpening(null);
      setMessage({ id, text: result.message });
    });
  }

  return (
    <>
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour changer d&apos;espace.
        </p>
      ) : null}
      <RowList>
        {rows.map((row) => {
          const messageId = `espace-${row.id}-message`;
          const error = message?.id === row.id ? message.text : null;
          return (
            <li key={row.id}>
              {/* Choix entre égaux : toute la ligne ouvre l'espace, aucune n'est l'action principale. */}
              <button
                type="button"
                disabled={opening !== null || offline}
                onClick={() => open(row.id)}
                aria-describedby={error ? messageId : undefined}
                className={cn(rowLinkClass, "disabled:cursor-wait")}
              >
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <RowTitle className="text-lg break-words">{row.name}</RowTitle>
                  <RowMeta>
                    {row.space} · {row.role}
                  </RowMeta>
                  {row.current ? <Status tone="done">Espace actuel</Status> : null}
                  {row.suspended ? (
                    <Status tone="problem">Suspendue : consultation seulement, les actions sont bloquées</Status>
                  ) : null}
                </span>
                {opening === row.id ? (
                  <LoaderCircle role="img" aria-label="Ouverture en cours" className="size-5 shrink-0 animate-spin" />
                ) : (
                  <RowChevron />
                )}
              </button>
              {error ? (
                <p id={messageId} role="alert" className="pb-4 text-sm font-medium text-destructive">
                  {error}
                </p>
              ) : null}
            </li>
          );
        })}
      </RowList>
    </>
  );
}
