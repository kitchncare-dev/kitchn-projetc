"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
  type FormEvent,
} from "react";
import { Check, FileText, LoaderCircle, Paperclip, Send, Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { SignupSteps } from "../_shared/signup-steps";

import {
  archiveDocument,
  submitProfile,
  uploadDocument,
  type DocumentType,
  type SubmitState,
  type UploadState,
  type UploadedDocument,
} from "./actions";
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES, TECHNICIAN_STEPS } from "./fields";

// Étape 3 : justificatifs (F10). Le compte et le dossier existent déjà : chaque pièce est déposée seule,
// puis le dossier est envoyé à l'administration. L'API dit ce qui manque (`incomplete_profile`).

const initialUpload: UploadState = { status: "idle", message: "", field: null, document: null };
const initialSubmit: SubmitState = { status: "idle", message: "", missing: [] };

const today = () => new Date().toISOString().slice(0, 10);

const inputClass =
  "block w-full min-w-0 rounded-md border border-input bg-card text-base text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 aria-invalid:border-destructive";

function formatDate(iso: string) {
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

/** Une ligne par type de justificatif : dépôt, ou fichier déposé avec possibilité de le retirer. */
function DocumentRow({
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
  const [error, setError] = useState<{ field: UploadState["field"]; message: string } | null>(null);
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
    const file = (form.elements.namedItem("file") as HTMLInputElement | null)?.files?.[0];
    const expires = (form.elements.namedItem("expires_on") as HTMLInputElement | null)?.value ?? "";
    if (!file) return setError({ field: "file", message: "Choisissez un fichier à déposer." });
    if (file.size > DOCUMENT_MAX_BYTES) {
      return setError({
        field: "file",
        message: "Ce fichier dépasse 10 Mo. Envoyez une photo moins lourde ou un PDF compressé.",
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
        {type.description ? <p className="text-sm text-muted-foreground">{type.description}</p> : null}
        {missing && document === null ? (
          <p className="text-sm text-destructive">À déposer avant d&apos;envoyer votre dossier.</p>
        ) : null}
      </div>

      {document ? (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex min-w-0 items-start gap-3">
            <Check aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
            <span className="min-w-0">
              <span className="block truncate font-medium">{document.original_name}</span>
              <span className="block text-sm text-muted-foreground">
                Déposé, en attente de vérification
                {document.expires_on ? ` · expire le ${formatDate(document.expires_on)}` : ""}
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
        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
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
              <span className="inline-flex h-9 shrink-0 items-center gap-2 rounded-sm bg-secondary px-3 text-sm font-medium text-secondary-foreground">
                <Paperclip aria-hidden="true" className="size-4" />
                Choisir un fichier
              </span>
              <span className={cn("min-w-0 truncate text-sm", fileName ? "text-foreground" : "text-muted-foreground")}>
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
                aria-describedby={error?.field === "expires_on" ? errorId : undefined}
                className={cn(inputClass, "h-12 px-3 sm:max-w-56")}
              />
            </div>
          ) : null}
          {error?.message ? (
            <p id={errorId} role="alert" className="text-sm text-destructive">
              {error.message}
            </p>
          ) : null}
          <Button type="submit" variant="outline" size="touch" isDisabled={pending} className="self-start">
            {pending ? (
              <>
                <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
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

export function DocumentsStep({ email, documentTypes }: { email: string; documentTypes: DocumentType[] }) {
  const [submitState, setSubmitState] = useState<SubmitState>(initialSubmit);
  const [submitting, startSubmit] = useTransition();
  const [uploaded, setUploaded] = useState<Record<string, boolean>>({});
  const headingRef = useRef<HTMLHeadingElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);

  // Arrivée sur l'étape, envoi réussi ou dossier incomplet : le focus suit (lecteurs d'écran, clavier).
  useEffect(() => {
    const target = submitState.status === "error" ? messageRef.current : headingRef.current;
    target?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [submitState]);

  const required = documentTypes.filter((type) => type.is_required);
  const optional = documentTypes.filter((type) => !type.is_required);
  // L'API désigne chaque manque par son champ (`documents.CODE`, `siret`) : le texte affiché est construit ici,
  // à partir du libellé du type de justificatif, pour ne jamais montrer de code technique.
  const labelOfCode = new Map(documentTypes.map((type) => [type.code, type.label]));
  // Une pièce déposée depuis le dernier envoi ne figure plus dans la liste des manques.
  const codeOf = (field: string) => (field.startsWith("documents.") ? field.slice("documents.".length) : "");
  const stillMissing = submitState.missing.filter((item) => !uploaded[codeOf(item.field)]);
  const missingCodes = new Set(stillMissing.map((item) => codeOf(item.field)).filter(Boolean));
  const missingLabels = stillMissing.map((item) =>
    item.field === "siret"
      ? "Un SIRET valide pour votre entreprise"
      : (labelOfCode.get(codeOf(item.field)) ?? item.message),
  );
  const showSubmitError =
    submitState.status === "error" && (submitState.missing.length === 0 || stillMissing.length > 0);
  const onChange = (code: string, isUploaded: boolean) =>
    setUploaded((current) => ({ ...current, [code]: isUploaded }));
  const requiredDone = required.filter((type) => uploaded[type.code]).length;

  if (submitState.status === "submitted") {
    return (
      <section aria-labelledby="dossier-envoye" className="flex flex-col gap-6">
        <Send aria-hidden="true" className="size-8 text-primary" />
        <h2
          id="dossier-envoye"
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold outline-none"
        >
          Votre dossier est envoyé
        </h2>
        <p className="text-muted-foreground">
          L&apos;administration vérifie vos informations et vos justificatifs. Vous recevrez des demandes
          d&apos;intervention une fois votre dossier accepté.
        </p>
        <p className="text-muted-foreground">
          Un lien de vérification a été envoyé à <span className="font-medium text-foreground">{email}</span>{" "}
          : ouvrez-le pour confirmer votre adresse.
        </p>
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <SignupSteps steps={TECHNICIAN_STEPS} current={3} headingRef={headingRef} />

      <p className="-mt-2 text-muted-foreground">
        Votre compte est créé. Déposez les pièces exigées, puis envoyez votre dossier : l&apos;administration
        le vérifie avant votre première mission.
      </p>

      {showSubmitError ? (
        <div
          ref={messageRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive outline-none"
        >
          <p>{submitState.message}</p>
          {missingLabels.length > 0 ? (
            <ul className="mt-2 list-disc pl-5">
              {missingLabels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {documentTypes.length === 0 ? (
        <p role="alert" className="text-sm text-destructive">
          La liste des justificatifs ne peut pas être affichée pour le moment. Votre compte et votre dossier
          sont enregistrés : rechargez la page plus tard pour les déposer.
        </p>
      ) : null}

      {required.length > 0 ? (
        <section aria-labelledby="pieces-exigees" className="flex flex-col">
          <h3 id="pieces-exigees" className="flex items-baseline justify-between gap-4 text-xl font-semibold">
            Pièces exigées
            <span className="font-sans text-sm font-normal text-muted-foreground">
              {requiredDone} sur {required.length}
            </span>
          </h3>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {required.map((type) => (
              <DocumentRow
                key={type.code}
                type={type}
                missing={missingCodes.has(type.code)}
                onChange={onChange}
              />
            ))}
          </ul>
        </section>
      ) : null}

      {optional.length > 0 ? (
        <section aria-labelledby="pieces-facultatives" className="flex flex-col">
          <h3 id="pieces-facultatives" className="text-xl font-semibold">
            Pièces facultatives
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Qualifications utiles selon les équipements que vous réparez.
          </p>
          <ul className="mt-2 divide-y divide-border border-y border-border">
            {optional.map((type) => (
              <DocumentRow
                key={type.code}
                type={type}
                missing={missingCodes.has(type.code)}
                onChange={onChange}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-col gap-3 border-t border-border pt-6">
        <Button
          type="button"
          size="touch"
          isDisabled={submitting}
          className="w-full sm:w-auto sm:self-end"
          onPress={() => startSubmit(async () => setSubmitState(await submitProfile()))}
        >
          {submitting ? (
            <>
              <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
              Envoi en cours
            </>
          ) : (
            <>
              <FileText aria-hidden="true" data-icon="inline-start" />
              Envoyer mon dossier
            </>
          )}
        </Button>
        <p className="text-sm text-muted-foreground sm:text-right">
          Vous pouvez aussi l&apos;envoyer plus tard : votre compte et votre dossier sont enregistrés.
        </p>
      </div>
    </div>
  );
}
