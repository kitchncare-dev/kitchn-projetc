"use client";

import { useId, useState, useTransition, type FormEvent } from "react";
import { Check, LoaderCircle, Paperclip, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  archiveDocument,
  uploadDocument,
  type DocumentType,
  type UploadState,
  type UploadedDocument,
} from "@/lib/technician/dossier-actions";
import {
  DOCUMENT_ACCEPT,
  DOCUMENT_MAX_BYTES,
} from "@/lib/technician/documents";
import { cn } from "@/lib/utils";

// Dépôt d'un justificatif (F10), commun à l'inscription (P03) et au dossier (T02).

const initialUpload: UploadState = {
  status: "idle",
  message: "",
  field: null,
  document: null,
};

const today = () => new Date().toISOString().slice(0, 10);

const inputClass =
  "block w-full min-w-0 rounded-full border border-input bg-card text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20 aria-invalid:border-destructive transition-[border-color,box-shadow] duration-200 hover:border-foreground/60";

function formatDate(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/** Une ligne par type de justificatif : dépôt, ou fichier déposé avec possibilité de le retirer. */
export function DocumentRow({
  type,
  missing,
  onChange,
}: {
  type: DocumentType;
  missing: boolean;
  onChange: (code: string, uploaded: boolean) => void;
}) {
  const [pending, startUpload] = useTransition();
  const [document, setDocument] = useState<UploadedDocument | null>(null);
  const [error, setError] = useState<{
    field: UploadState["field"];
    message: string;
  } | null>(null);
  const [removing, setRemoving] = useState(false);
  const [removeError, setRemoveError] = useState("");
  const [fileName, setFileName] = useState("");
  const fileId = useId();
  const fileLabelId = useId();
  const fileHintId = useId();
  const expiryId = useId();
  const errorId = useId();

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const file = (form.elements.namedItem("file") as HTMLInputElement | null)
      ?.files?.[0];
    const expires =
      (form.elements.namedItem("expires_on") as HTMLInputElement | null)
        ?.value ?? "";
    if (!file)
      return setError({
        field: "file",
        message: "Choisissez un fichier à déposer.",
      });
    if (file.size > DOCUMENT_MAX_BYTES) {
      return setError({
        field: "file",
        message:
          "Ce fichier dépasse 10 Mo. Envoyez une photo moins lourde ou un PDF compressé.",
      });
    }
    if (type.requires_expiry && !expires) {
      return setError({
        field: "expires_on",
        message: "Indiquez la date d'expiration inscrite sur le document.",
      });
    }
    setError(null);
    const formData = new FormData(form);
    startUpload(async () => {
      const result = await uploadDocument(initialUpload, formData);
      if (result.status === "uploaded" && result.document) {
        setDocument(result.document);
        onChange(type.code, true);
      } else {
        setError({ field: result.field, message: result.message });
      }
    });
  }

  async function remove() {
    if (!document) return;
    setRemoving(true);
    setRemoveError("");
    const result = await archiveDocument(document.id);
    setRemoving(false);
    if (result.ok) {
      setDocument(null);
      onChange(type.code, false);
    } else {
      setRemoveError(result.message);
    }
  }

  return (
    <li className="flex flex-col gap-4 py-6">
      <div className="flex flex-col gap-1">
        <h3 className="flex flex-wrap items-baseline gap-x-2 font-heading text-lg font-medium">
          {type.label}
          <span className="font-sans text-sm font-normal text-muted-foreground">
            {type.is_required ? "exigé" : "facultatif"}
          </span>
        </h3>
        {type.description ? (
          <p className="text-sm text-muted-foreground">{type.description}</p>
        ) : null}
        {missing && document === null ? (
          <p className="text-sm text-destructive">
            À déposer avant d&apos;envoyer votre dossier.
          </p>
        ) : null}
      </div>

      {document ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex min-w-0 items-start gap-3">
            <Check
              aria-hidden="true"
              className="mt-0.5 size-5 shrink-0 text-primary"
            />
            <span className="min-w-0">
              <span className="block truncate font-medium">
                {document.original_name}
              </span>
              <span className="block text-sm text-muted-foreground">
                Déposé, en attente de vérification
                {document.expires_on
                  ? ` · expire le ${formatDate(document.expires_on)}`
                  : ""}
              </span>
            </span>
          </p>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="min-h-11 self-start text-base"
            isDisabled={removing}
            onPress={remove}
          >
            {removing ? "Retrait…" : "Retirer"}
          </Button>
          {removeError ? (
            <p role="alert" className="text-sm text-destructive">
              {removeError}
            </p>
          ) : null}
        </div>
      ) : (
        <form
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="document_type" value={type.code} />
          <div className="flex flex-col gap-2">
            <span id={fileLabelId} className="text-sm font-medium">
              Fichier
            </span>
            {/* Le sélecteur natif affiche ses textes dans la langue du navigateur : il reste dans la page,
                pour le clavier et les lecteurs d'écran, mais c'est ce cadre en français qu'on voit et touche. */}
            <input
              id={fileId}
              name="file"
              type="file"
              accept={DOCUMENT_ACCEPT}
              disabled={pending}
              onChange={(event) => {
                setFileName(event.currentTarget.files?.[0]?.name ?? "");
                setError(null);
              }}
              aria-labelledby={fileLabelId}
              aria-invalid={error?.field === "file" || undefined}
              aria-describedby={error?.field === "file" ? errorId : fileHintId}
              className="peer sr-only"
            />
            <label
              htmlFor={fileId}
              className={cn(
                inputClass,
                "flex min-h-12 cursor-pointer items-center gap-3 p-1.5 peer-focus-visible:border-ring peer-focus-visible:ring-3 peer-focus-visible:ring-ring/30 peer-disabled:cursor-not-allowed peer-disabled:opacity-60 peer-aria-invalid:border-destructive",
              )}
            >
              <span className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full bg-secondary px-4 text-sm font-medium text-secondary-foreground">
                <Paperclip aria-hidden="true" className="size-4" />
                Choisir un fichier
              </span>
              <span
                className={cn(
                  "min-w-0 truncate text-sm",
                  fileName ? "text-foreground" : "text-muted-foreground",
                )}
              >
                {fileName || "Aucun fichier choisi"}
              </span>
            </label>
            <p id={fileHintId} className="text-sm text-muted-foreground">
              Photo ou PDF, 10 Mo au plus.
            </p>
          </div>
          {type.requires_expiry ? (
            <div className="flex flex-col gap-2">
              <label htmlFor={expiryId} className="text-sm font-medium">
                Date d&apos;expiration
              </label>
              <input
                id={expiryId}
                name="expires_on"
                type="date"
                min={today()}
                disabled={pending}
                onChange={() => setError(null)}
                aria-invalid={error?.field === "expires_on" || undefined}
                aria-describedby={
                  error?.field === "expires_on" ? errorId : undefined
                }
                className={cn(inputClass, "h-12 px-5 sm:max-w-56")}
              />
            </div>
          ) : null}
          {error?.message ? (
            <p id={errorId} role="alert" className="text-sm text-destructive">
              {error.message}
            </p>
          ) : null}
          <Button
            type="submit"
            variant="outline"
            size="touch"
            isDisabled={pending}
            className="self-start"
          >
            {pending ? (
              <>
                <LoaderCircle
                  aria-hidden="true"
                  data-icon="inline-start"
                  className="animate-spin"
                />
                Envoi en cours
              </>
            ) : (
              <>
                <Upload aria-hidden="true" data-icon="inline-start" />
                Déposer
              </>
            )}
          </Button>
        </form>
      )}
    </li>
  );
}
