"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { FileText, LoaderCircle, X } from "lucide-react";

import { DocumentRow } from "@/components/technician/document-row";
import { Button } from "@/components/ui/button";
import {
  archiveDocument,
  submitProfile,
  type DocumentType,
  type SubmitState,
} from "@/lib/technician/dossier-actions";

// Actions du dossier (T02) : après chaque changement, la page est relue depuis l'API (router.refresh).

export function UploadRow({
  type,
  missing,
}: {
  type: DocumentType;
  missing: boolean;
}) {
  const router = useRouter();
  return (
    <DocumentRow
      type={type}
      missing={missing}
      onChange={() => router.refresh()}
    />
  );
}

/** Croix d'un justificatif déposé : il est retiré, un autre fichier peut être choisi à la place. */
export function RemoveDocument({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon-lg"
        className="size-11 shrink-0"
        aria-label={`Retirer ${name}`}
        isDisabled={pending}
        onPress={() =>
          startTransition(async () => {
            const result = await archiveDocument(id);
            if (result.ok) router.refresh();
            else setError(result.message);
          })
        }
        isPending={pending}
      >
        <X aria-hidden="true" />
      </Button>
      {error ? (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </>
  );
}

export function SubmitDossier({ labels }: { labels: Record<string, string> }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [state, setState] = useState<SubmitState | null>(null);
  const missing = (state?.missing ?? []).map((item) =>
    item.field === "siret"
      ? "Un SIRET valide pour votre entreprise"
      : (labels[item.field.replace(/^documents\./, "")] ?? item.message),
  );

  return (
    <div className="flex flex-col gap-3">
      {state?.status === "error" ? (
        <div
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <p>{state.message}</p>
          {missing.length > 0 ? (
            <ul className="mt-2 list-disc pl-5">
              {missing.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
      <Button
        type="button"
        size="touch"
        isDisabled={pending}
        className="w-full sm:w-auto sm:self-start"
        onPress={() =>
          startTransition(async () => {
            const result = await submitProfile();
            setState(result);
            if (result.status === "submitted") router.refresh();
          })
        }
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
            <FileText aria-hidden="true" data-icon="inline-start" />
            Envoyer mon dossier
          </>
        )}
      </Button>
    </div>
  );
}
