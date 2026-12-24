"use client";

import { useRef, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { addLibrary, renameLibrary } from "@/lib/customer/establishment-actions";
import type { EstablishmentLibrary } from "@/lib/customer/establishments";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Bibliothèques d'un établissement (R21, F08) : liste, renommer, ajouter. Une bibliothèque mène à ses équipements.

export function LibrariesSection({
  establishmentId,
  libraries,
  canManage,
}: {
  establishmentId: string;
  libraries: EstablishmentLibrary[];
  canManage: boolean;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState("");
  const key = useRef<string | null>(null);

  function save() {
    if (editing === "new") {
      key.current ??= crypto.randomUUID();
      const sent = key.current;
      run(() => addLibrary(establishmentId, name, sent), "Bibliothèque ajoutée", () => {
        key.current = null;
        setEditing(null);
      });
    } else if (editing) {
      const id = editing;
      run(() => renameLibrary(id, name), "Bibliothèque renommée", () => setEditing(null));
    }
  }

  const form = (label: string) => (
    <form
      className="flex flex-col gap-3 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      <TextField label={label} isRequired autoFocus maxLength={100} value={name} onChange={(value) => { key.current = null; setName(value); }} />
      <ActionNotes offline={offline} what="enregistrer" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy || !name.trim()} isPending={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setEditing(null)}>
          Annuler
        </Button>
      </div>
    </form>
  );

  return (
    <div className="flex flex-col gap-4">
      {libraries.length === 0 ? (
        <p className="text-muted-foreground">Aucune bibliothèque.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {libraries.map((library) => (
            <li key={library.id}>
              {editing === library.id ? (
                form("Nom de la bibliothèque")
              ) : (
                <div className="flex items-center justify-between gap-3 py-2">
                  <a
                    href={`/equipements?bibliotheque=${encodeURIComponent(library.id)}`}
                    className="flex min-h-11 min-w-0 items-center rounded-md font-medium hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <span className="truncate">{library.name}</span>
                  </a>
                  {canManage ? (
                    <Button
                      variant="ghost"
                      size="touch"
                      className="shrink-0"
                      aria-label={`Renommer ${library.name}`}
                      isDisabled={editing !== null}
                      onPress={() => { setName(library.name); setEditing(library.id); }}
                    >
                      Renommer
                    </Button>
                  ) : null}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {canManage && editing === "new" ? form("Nouvelle bibliothèque") : null}
      {canManage && editing === null ? (
        <Button variant="outline" size="touch" className="self-start" onPress={() => { setName(""); setEditing("new"); }}>
          Ajouter une bibliothèque
        </Button>
      ) : null}
    </div>
  );
}
