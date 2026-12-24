"use client";

import { Pencil, Plus, X } from "lucide-react";
import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { insetClass } from "@/components/ui/confirm";
import { TextField } from "@/components/ui/field";
import { RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { createDocumentType, updateDocumentType } from "@/lib/admin/technician-actions";
import type { DocumentTypeInput, DocumentTypeRow } from "@/lib/admin/technicians";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

// Types de justificatifs (A22) : une ligne par type, « Modifier » l'ouvre ; « Ajouter un type » en bas.
// Les changements valent pour les dossiers suivants : l'API les audite.

const EMPTY: DocumentTypeInput = { label: "", description: "", is_required: true, requires_expiry: true, is_active: true };

function Fields({
  values,
  onChange,
  showActive,
  errors,
}: {
  values: DocumentTypeInput;
  onChange: (values: DocumentTypeInput) => void;
  showActive: boolean;
  errors: Partial<Record<string, string>>;
}) {
  return (
    <>
      <TextField label="Libellé" isRequired maxLength={150} value={values.label} errorMessage={errors.label} onChange={(label) => onChange({ ...values, label })} />
      <TextField
        label="Aide"
        optional
        multiline
        maxLength={1000}
        description="Affichée au technicien sous le libellé."
        value={values.description}
        errorMessage={errors.description}
        onChange={(description) => onChange({ ...values, description })}
      />
      <Checkbox isSelected={values.is_required} onChange={(is_required) => onChange({ ...values, is_required })}>
        Exigé pour être accepté
      </Checkbox>
      <Checkbox isSelected={values.requires_expiry} onChange={(requires_expiry) => onChange({ ...values, requires_expiry })}>
        Date d&apos;expiration demandée
      </Checkbox>
      {showActive ? (
        <Checkbox isSelected={values.is_active} onChange={(is_active) => onChange({ ...values, is_active })}>
          Actif (proposé aux techniciens)
        </Checkbox>
      ) : null}
    </>
  );
}

export function DocumentTypeRowEditor({ type, canEdit }: { type: DocumentTypeRow; canEdit: boolean }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const initial: DocumentTypeInput = {
    label: type.label,
    description: type.description ?? "",
    is_required: type.is_required,
    requires_expiry: type.requires_expiry,
    is_active: type.is_active,
  };
  const [values, setValues] = useState(initial);
  const flags = [type.is_required ? "Exigé" : "Facultatif", type.requires_expiry ? "avec expiration" : "sans expiration"].join(" · ");

  return (
    <li className="flex flex-col gap-3 px-4 py-3 sm:px-3">
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <RowTitle className={type.is_active ? undefined : "text-muted-foreground"}>{type.label}</RowTitle>
          <RowMeta className="break-words">
            {type.code} · {flags}
          </RowMeta>
          {type.is_active ? null : <Status tone="off">Inactif</Status>}
        </div>
        {canEdit ? (
          <Button variant="ghost" size="icon" className="shrink-0" aria-expanded={open} aria-label={`${open ? "Fermer" : "Modifier"} ${type.label}`} onPress={() => setOpen(!open)}>
            {open ? <X aria-hidden="true" /> : <Pencil aria-hidden="true" />}
          </Button>
        ) : null}
      </div>
      {open ? (
        <form
          className={cn(insetClass, "mb-2 max-w-2xl")}
          onSubmit={(event) => {
            event.preventDefault();
            run(() => updateDocumentType(type.id, values), "Type enregistré", () => setOpen(false));
          }}
        >
          <Fields values={values} onChange={setValues} showActive errors={fields} />
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" className="w-full sm:w-auto sm:self-start" isDisabled={busy || !values.label.trim()} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function NewDocumentType() {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [values, setValues] = useState(EMPTY);

  if (!open)
    return (
      <Button variant="outline" className="w-full sm:w-auto sm:self-start" onPress={() => setOpen(true)}>
        <Plus aria-hidden="true" />
        Ajouter un type
      </Button>
    );
  return (
    <form
      className={cn(insetClass, "max-w-2xl")}
      onSubmit={(event) => {
        event.preventDefault();
        run(() => createDocumentType(code, values), "Type ajouté", () => {
          setOpen(false);
          setCode("");
          setValues(EMPTY);
        });
      }}
    >
      <TextField
        label="Code"
        isRequired
        maxLength={50}
        description="Majuscules, chiffres et _ ; ne change plus ensuite. Exemple : ATTESTATION_URSSAF."
        value={code}
        errorMessage={fields.code}
        onChange={(value) => setCode(value.toUpperCase().replace(/[^A-Z0-9_]/g, ""))}
      />
      <Fields values={values} onChange={setValues} showActive={false} errors={fields} />
      <ActionNotes offline={offline} what="ajouter" message={message} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" isDisabled={busy || code.length < 2 || !values.label.trim()} isPending={pending}>
          {pending ? "Enregistrement…" : "Ajouter"}
        </Button>
        <Button variant="outline" isDisabled={pending} onPress={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
