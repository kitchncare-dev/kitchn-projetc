"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { LoaderCircle, Paperclip, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { controlClass } from "@/components/ui/control";
import { fileLabelFocus, fileRowClass } from "@/components/ui/form-section";
import { Status } from "@/components/ui/status";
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

// Dépôt d'un justificatif (F10), commun à l'inscription (P03) et au dossier (T02). Sans bouton « Déposer » (demande du
// propriétaire, 2026-12-23) : le fichier part dès qu'il est choisi, ou dès que sa date d'expiration est complète ; la
// croix le retire pour en choisir un autre. « Envoyer mon dossier » envoie les pièces déjà déposées.

/** Attente après la dernière frappe dans la date : une année se tape chiffre par chiffre. */
const DATE_DEBOUNCE_MS = 800;

const initialUpload: UploadState = {
  status: "idle",
  message: "",
  field: null,
  document: null,
};

const today = () => new Date().toISOString().slice(0, 10);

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
  // Fichier choisi, en attente de sa date d'expiration ou d'un nouvel essai
  const [file, setFile] = useState<File | null>(null);
  const [expiresOn, setExpiresOn] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const timer = useRef<number | null>(null);
  const fileId = useId();
  const fileLabelId = useId();
  const fileHintId = useId();
  const expiryId = useId();
  const errorId = useId();

  const cancelTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancelTimer, []);

  function upload(chosen: File, expires: string) {
    cancelTimer();
    setError(null);
    const formData = new FormData();
    formData.set("document_type", type.code);
    formData.set("file", chosen, chosen.name);
    if (type.requires_expiry) formData.set("expires_on", expires);
    startUpload(async () => {
      const result = await uploadDocument(initialUpload, formData);
      if (result.status === "uploaded" && result.document) {
        setDocument(result.document);
        setFile(null);
        setExpiresOn("");
        onChange(type.code, true);
      } else {
        setError({ field: result.field, message: result.message });
      }
    });
  }

  function chooseFile(chosen: File | undefined) {
    if (!chosen) return;
    cancelTimer();
    if (chosen.size > DOCUMENT_MAX_BYTES) {
      setFile(null);
      setError({
        field: "file",
        message:
          "Ce fichier dépasse 10 Mo. Envoyez une photo moins lourde ou un PDF compressé.",
      });
      return;
    }
    setFile(chosen);
    setError(null);
    if (!type.requires_expiry || expiresOn >= today()) upload(chosen, expiresOn);
  }

  function changeExpiry(value: string) {
    cancelTimer();
    setExpiresOn(value);
    setError(null);
    if (file && value >= today())
      timer.current = window.setTimeout(() => upload(file, value), DATE_DEBOUNCE_MS);
  }

  function discard() {
    cancelTimer();
    setFile(null);
    setError(null);
    inputRef.current?.focus();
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
    <li className="flex flex-col gap-4 py-5">
      <DocumentHeading type={type}>
        {type.description ? <p className="max-w-prose text-sm text-muted-foreground">{type.description}</p> : null}
        {missing && document === null ? <Status tone="todo">À déposer avant d&apos;envoyer votre dossier</Status> : null}
      </DocumentHeading>

      {document ? (
        <>
          <div className={fileRowClass}>
            <span className="flex min-w-0 flex-col py-2">
              <span className="truncate font-medium">{document.original_name}</span>
              <Status tone="wait">
                Déposé, en attente de vérification
                {document.expires_on ? ` · expire le ${formatDate(document.expires_on)}` : ""}
              </Status>
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Retirer ${document.original_name}`}
              isDisabled={removing}
              onPress={remove}
            >
              {removing ? <LoaderCircle aria-hidden="true" className="animate-spin" /> : <X aria-hidden="true" />}
            </Button>
          </div>
          {removeError ? (
            <p role="alert" className="text-sm font-medium text-destructive">
              {removeError}
            </p>
          ) : null}
        </>
      ) : (
        <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-start">
          {type.requires_expiry ? (
            <div className="flex flex-col gap-2 sm:w-56">
              <label htmlFor={expiryId} className="text-sm font-medium">
                Date d&apos;expiration du document
              </label>
              <input
                id={expiryId}
                name="expires_on"
                type="date"
                min={today()}
                disabled={pending}
                value={expiresOn}
                onChange={(event) => changeExpiry(event.currentTarget.value)}
                aria-invalid={error?.field === "expires_on" || undefined}
                aria-describedby={error?.field === "expires_on" ? errorId : undefined}
                className={controlClass}
              />
            </div>
          ) : null}
          <div className="flex min-w-0 flex-1 flex-col gap-2 sm:basis-72">
            <span id={fileLabelId} className="text-sm font-medium">
              Fichier
            </span>
            {/* Le sélecteur natif affiche ses textes dans la langue du navigateur : il reste dans la page, pour le
                clavier et les lecteurs d'écran, mais c'est ce bouton en français qu'on voit et touche. */}
            <input
              ref={inputRef}
              id={fileId}
              type="file"
              accept={DOCUMENT_ACCEPT}
              disabled={pending}
              onChange={(event) => {
                const chosen = event.currentTarget.files?.[0];
                // Champ vidé : le même fichier peut être choisi de nouveau après une erreur
                event.currentTarget.value = "";
                chooseFile(chosen);
              }}
              aria-labelledby={fileLabelId}
              aria-invalid={error?.field === "file" || undefined}
              aria-describedby={error?.field === "file" ? errorId : fileHintId}
              className="peer sr-only"
            />
            {file ? (
              <div className={cn(fileRowClass, "min-h-13")}>
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  {pending ? (
                    <LoaderCircle aria-hidden="true" className="size-5 shrink-0 motion-safe:animate-spin" />
                  ) : (
                    <Paperclip aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                  )}
                  <span className="truncate">{file.name}</span>
                </span>
                {pending ? null : (
                  <Button type="button" variant="ghost" size="icon" aria-label={`Retirer ${file.name}`} onPress={discard}>
                    <X aria-hidden="true" />
                  </Button>
                )}
              </div>
            ) : (
              <label
                htmlFor={fileId}
                className={cn(buttonVariants({ variant: "outline", size: "touch" }), fileLabelFocus, "w-full sm:w-fit")}
              >
                <Paperclip aria-hidden="true" />
                Choisir un fichier
              </label>
            )}
            <p id={fileHintId} role="status" className="text-sm text-muted-foreground">
              {pending
                ? "Dépôt en cours…"
                : file && type.requires_expiry && !error && expiresOn < today()
                  ? expiresOn
                    ? "Cette date est passée : retirez ce fichier et choisissez un document en cours de validité."
                    : "Indiquez la date d'expiration : le fichier sera déposé aussitôt."
                  : "Photo ou PDF, 10 Mo au plus. Il est déposé dès que vous l'avez choisi."}
            </p>
          </div>
          {error?.message ? (
            <p id={errorId} role="alert" className="w-full text-sm font-medium text-destructive">
              {error.message}
            </p>
          ) : null}
          {file && error && !pending ? (
            <Button
              type="button"
              variant="outline"
              isDisabled={type.requires_expiry && expiresOn < today()}
              onPress={() => upload(file, expiresOn)}
            >
              Réessayer
            </Button>
          ) : null}
        </div>
      )}
    </li>
  );
}

/** Nom d'une pièce du dossier, et si elle est exigée. */
export function DocumentHeading({ type, children }: { type: DocumentType; children?: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <h3 className="flex flex-wrap items-baseline gap-x-2 text-lg font-bold">
        {type.label}
        {type.is_required ? null : <span className="font-sans text-sm font-normal text-muted-foreground">facultatif</span>}
      </h3>
      {children}
    </div>
  );
}
