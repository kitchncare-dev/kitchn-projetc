"use client";

import { useRef, useState } from "react";
import { FileText } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { MediaLink } from "@/components/media/media-gallery";
import { Button } from "@/components/ui/button";
import { cardClass } from "@/components/ui/card-list";
import { cn } from "@/lib/utils";
import { compressPhoto } from "@/lib/photo-compression";
import { TextField } from "@/components/ui/field";
import { addEquipmentDocument, removeEquipmentDocument } from "@/lib/customer/equipment-detail-actions";
import {
  DOCUMENT_KINDS,
  DOCUMENT_KIND_LABEL,
  type EquipmentDocument,
} from "@/lib/customer/equipment-detail";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { mediaKind } from "@/lib/media";

// Photos et documents (R12, F08) : liste, téléchargement, ajout (un fichier par envoi), retrait.

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "Europe/Paris" });

export function DocumentsSection({
  equipmentId,
  documents,
  canAdd,
  canRemove,
}: {
  equipmentId: string;
  documents: EquipmentDocument[];
  canAdd: boolean;
  canRemove: boolean;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [adding, setAdding] = useState(false);
  const [kind, setKind] = useState("");
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const key = useRef<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  function add() {
    if (!file) return;
    key.current ??= crypto.randomUUID();
    const sent = key.current;
    const data = new FormData();
    data.set("file", file);
    data.set("kind", kind);
    data.set("title", title);
    run(() => addEquipmentDocument(equipmentId, data, sent), "Document ajouté", () => {
      key.current = null;
      setAdding(false);
      setKind("");
      setTitle("");
      setFile(null);
    });
  }

  return (
    <div className="flex flex-col gap-4">
      {documents.length === 0 ? (
        <p className="text-muted-foreground">Aucun document.</p>
      ) : (
        <ul className={cn(cardClass, "divide-y divide-border py-1 sm:py-1")}>
          {documents.map((document) => (
            <li key={document.id} className="flex items-center justify-between gap-3 py-2">
              <MediaLink
                item={{
                  src: `/bff/equipements/${encodeURIComponent(equipmentId)}/documents/${encodeURIComponent(document.id)}`,
                  kind: mediaKind(document.mime_type),
                  name: document.title ?? document.original_name,
                }}
                className="flex min-h-11 min-w-0 items-center gap-3 rounded-md hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <FileText aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate font-medium">{document.title ?? document.original_name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {DOCUMENT_KIND_LABEL[document.kind]} · {dateFormat.format(new Date(document.created_at))}
                  </span>
                </span>
              </MediaLink>
              {canRemove ? (
                <Button
                  variant="ghost"
                  size="touch"
                  className="shrink-0 text-destructive"
                  isDisabled={busy}
                  aria-label={`Retirer ${document.title ?? document.original_name}`}
                  onPress={() => run(() => removeEquipmentDocument(document.id), "Document retiré")}
                >
                  Retirer
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      )}

      {canAdd && !adding ? (
        <Button variant="outline" size="touch" className="self-start" onPress={() => setAdding(true)}>
          Ajouter un document
        </Button>
      ) : null}
      {canAdd && adding ? (
        <div className="flex flex-col gap-4 border-y border-border py-4">
          <SelectField
            label="Type"
            value={kind}
            onChange={setKind}
            placeholder="Choisir"
            options={DOCUMENT_KINDS.map((value) => ({ value, label: DOCUMENT_KIND_LABEL[value] }))}
          />
          <TextField label="Titre" optional maxLength={150} value={title} onChange={setTitle} />
          <div className="flex flex-col gap-2">
            <span id="document-file-label" className="text-sm font-medium">
              Fichier
            </span>
            {/* Champ natif masqué : son bouton serait en anglais selon le navigateur. */}
            <input
              ref={fileInput}
              id="document-file"
              type="file"
              accept="image/*,application/pdf"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                key.current = null;
                const chosen = event.target.files?.[0] ?? null;
                setFile(chosen);
                if (chosen) void compressPhoto(chosen).then((ready) => setFile((current) => (current === chosen ? ready : current)));
              }}
            />
            <div className="flex min-w-0 items-center gap-3">
              <Button variant="outline" size="touch" className="shrink-0" aria-describedby="document-file-label" onPress={() => fileInput.current?.click()}>
                Choisir un fichier
              </Button>
              <span className="min-w-0 truncate text-sm text-muted-foreground">{file ? file.name : "Aucun fichier"}</span>
            </div>
          </div>
          <ActionNotes offline={offline} what="ajouter un document" message={message} />
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button size="touch" isDisabled={busy || !file || !kind} onPress={add} isPending={pending}>
              {pending ? "Envoi…" : "Ajouter"}
            </Button>
            <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setAdding(false)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <ActionNotes offline={false} what="" message={adding ? null : message} />
      )}
    </div>
  );
}
