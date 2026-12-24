"use client";

import { useState, useTransition } from "react";
import { LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useIsOffline } from "@/lib/offline/connection";

import { openSpace } from "./actions";

export type SpaceRow = {
  id: string;
  name: string;
  space: string;
  role: string;
  suspended: boolean;
  current: boolean;
};

/** Organisations de la personne, une par ligne, avec « Ouvrir ». */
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
      <ul className="divide-y divide-border border-y border-border">
        {rows.map((row) => {
          const messageId = `espace-${row.id}-message`;
          const error = message?.id === row.id ? message.text : null;
          return (
            <li key={row.id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-medium">
                  <span className="min-w-0 break-words">{row.name}</span>
                  {row.current ? (
                    <span className="rounded-full bg-secondary px-2 text-sm font-normal text-secondary-foreground">
                      Espace actuel
                    </span>
                  ) : null}
                  {row.suspended ? (
                    <span className="rounded-full border border-destructive/40 px-2 text-sm font-normal text-destructive">
                      Suspendue
                    </span>
                  ) : null}
                </p>
                <p className="text-sm text-muted-foreground">
                  {row.space} · {row.role}
                </p>
                {row.suspended ? (
                  <p className="mt-1 text-sm text-muted-foreground">
                    Consultation seulement : les actions sont bloquées pendant la suspension.
                  </p>
                ) : null}
                {error ? (
                  <p id={messageId} role="alert" className="mt-2 text-sm font-medium text-destructive">
                    {error}
                  </p>
                ) : null}
              </div>
              <Button
                // Choix entre égaux : aucune ligne n'est l'action principale.
                variant="outline"
                size="touch"
                className="w-full shrink-0 sm:w-auto"
                isDisabled={opening !== null || offline}
                onPress={() => open(row.id)}
                aria-describedby={error ? messageId : undefined}
                aria-label={`Ouvrir ${row.name}`}
              >
                {opening === row.id ? (
                  <>
                    <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
                    Ouverture…
                  </>
                ) : (
                  "Ouvrir"
                )}
              </Button>
            </li>
          );
        })}
      </ul>
    </>
  );
}
