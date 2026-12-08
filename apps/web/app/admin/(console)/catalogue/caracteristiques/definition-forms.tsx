"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { VALUE_TYPE_LABEL, type AttributeDefinition } from "@/lib/admin/catalog";
import { createAttributeDefinition, updateAttributeDefinition } from "@/lib/admin/catalog-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// A33 : caractéristiques communes à tous les types (puissance, volume…). Le code et la nature ne changent
// plus après la création (les valeurs des équipements y sont rattachées) ; libellé, unité et choix, oui.

const TYPES = Object.entries(VALUE_TYPE_LABEL).map(([value, label]) => ({ value, label }));

function Shared({
  values,
  setValues,
  valueType,
  errors,
}: {
  values: { label: string; unit: string; allowed_values: string };
  setValues: (values: { label: string; unit: string; allowed_values: string }) => void;
  valueType: string;
  errors: Partial<Record<string, string>>;
}) {
  return (
    <>
      <TextField label="Libellé" isRequired maxLength={100} value={values.label} onChange={(label) => setValues({ ...values, label })} errorMessage={errors.label} />
      {valueType === "NUMBER" || valueType === "TEXT" ? (
        <TextField label="Unité" optional maxLength={20} description="Par exemple kW, L ou °C." value={values.unit} onChange={(unit) => setValues({ ...values, unit })} errorMessage={errors.unit} />
      ) : null}
      {valueType === "ENUM" ? (
        <TextField
          label="Choix proposés"
          isRequired
          multiline
          description="Un choix par ligne."
          value={values.allowed_values}
          onChange={(allowed_values) => setValues({ ...values, allowed_values })}
          errorMessage={errors.allowed_values}
        />
      ) : null}
    </>
  );
}

export function DefinitionRow({ definition }: { definition: AttributeDefinition }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState({ label: definition.label, unit: definition.unit ?? "", allowed_values: (definition.allowed_values ?? []).join("\n") });
  const summary = [VALUE_TYPE_LABEL[definition.value_type] ?? definition.value_type, definition.unit, definition.allowed_values?.join(", ")].filter(Boolean).join(" · ");

  return (
    <li className="flex flex-col gap-4 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">{definition.label}</p>
          <p className="text-sm break-words text-muted-foreground">
            {definition.code} · {summary}
          </p>
        </div>
        <Button variant="ghost" size="touch" className="shrink-0" aria-expanded={open} aria-label={`${open ? "Fermer" : "Modifier"} ${definition.label}`} onPress={() => setOpen(!open)}>
          {open ? "Fermer" : "Modifier"}
        </Button>
      </div>
      {open ? (
        <form
          className="flex flex-col gap-4 border-l-2 border-border pl-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => updateAttributeDefinition(definition.id, { ...values, value_type: definition.value_type }), "Caractéristique enregistrée", () => setOpen(false));
          }}
        >
          <Shared values={values} setValues={setValues} valueType={definition.value_type} errors={fields} />
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" size="touch" className="sm:self-start" isDisabled={busy || !values.label.trim()}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

const EMPTY = { label: "", unit: "", allowed_values: "" };

export function NewDefinition() {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [valueType, setValueType] = useState("NUMBER");
  const [values, setValues] = useState(EMPTY);

  if (!open)
    return (
      <Button variant="outline" size="touch" className="w-full sm:w-auto sm:self-start" onPress={() => setOpen(true)}>
        Ajouter une caractéristique
      </Button>
    );
  return (
    <form
      className="flex flex-col gap-4 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => createAttributeDefinition({ ...values, code, value_type: valueType }), "Caractéristique ajoutée", () => {
          setCode("");
          setValues(EMPTY);
          setOpen(false);
        });
      }}
    >
      <TextField
        label="Code"
        isRequired
        maxLength={50}
        description="Minuscules, chiffres et « _ », commençant par une lettre (par exemple power_kw). Il ne change plus ensuite."
        value={code}
        onChange={(value) => setCode(value.toLowerCase())}
        errorMessage={fields.code}
      />
      <SelectField label="Nature de la valeur" value={valueType} onChange={setValueType} options={TYPES} error={fields.value_type} />
      <Shared values={values} setValues={setValues} valueType={valueType} errors={fields} />
      <ActionNotes offline={offline} what="ajouter" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy || !code.trim() || !values.label.trim()}>
          {pending ? "Ajout…" : "Ajouter"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
