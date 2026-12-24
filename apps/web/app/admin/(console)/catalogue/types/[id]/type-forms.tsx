"use client";

import { ArrowDown, ArrowUp, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/field";
import { FormSection } from "@/components/ui/form-section";
import { RowMeta, RowTitle } from "@/components/ui/row-list";
import { VALUE_TYPE_LABEL, type AttributeDefinition } from "@/lib/admin/catalog";
import { setTypeAttributes, updateType } from "@/lib/admin/catalog-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// A31 : modifier un type de produit et l'ensemble ordonné de ses caractéristiques (l'API remplace tout
// l'ensemble). En ligne seulement (ADR 0013).

type TypeValues = { category_id: string; name: string; description: string; is_active: boolean };

export function TypeEditor({ typeId, initial, categories }: { typeId: string; initial: TypeValues; categories: { value: string; label: string }[] }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [values, setValues] = useState(initial);
  const changed = (Object.keys(initial) as (keyof TypeValues)[]).some((key) => initial[key] !== values[key]);
  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => updateType(typeId, values), "Type enregistré");
      }}
    >
      <FormSection split title="Type">
        <TextField label="Nom" isRequired maxLength={150} value={values.name} onChange={(name) => setValues({ ...values, name })} errorMessage={fields.name} />
        <SelectField label="Catégorie" value={values.category_id} onChange={(category_id) => setValues({ ...values, category_id })} options={categories} error={fields.category_id} />
        <TextField label="Description" optional multiline maxLength={1000} value={values.description} onChange={(description) => setValues({ ...values, description })} errorMessage={fields.description} />
        <Checkbox isSelected={values.is_active} onChange={(is_active) => setValues({ ...values, is_active })}>
          Actif (proposé à l&apos;ajout d&apos;un équipement)
        </Checkbox>
      </FormSection>
      <div className="flex flex-col gap-3 lg:pl-82">
        <ActionNotes offline={offline} what="enregistrer" message={message} />
        <Button type="submit" variant="outline" className="sm:self-start" isDisabled={busy || !changed || !values.name.trim()} isPending={pending}>
          {pending ? "Enregistrement…" : "Enregistrer le type"}
        </Button>
      </div>
    </form>
  );
}

type Item = { definition: AttributeDefinition; is_required: boolean };

const describe = (definition: AttributeDefinition) =>
  [VALUE_TYPE_LABEL[definition.value_type] ?? definition.value_type, definition.unit, definition.allowed_values?.join(", ")].filter(Boolean).join(" · ");

export function AttributesEditor({ typeId, initial, definitions }: { typeId: string; initial: Item[]; definitions: AttributeDefinition[] }) {
  const { run, clear, pending, offline, message, busy } = useOnlineAction();
  const [items, setItems] = useState(initial);
  const [adding, setAdding] = useState("");
  const signature = (list: Item[]) => list.map((item) => `${item.definition.id}:${item.is_required}`).join("|");
  const changed = signature(items) !== signature(initial);
  const available = definitions.filter((definition) => !items.some((item) => item.definition.id === definition.id));
  const update = (next: Item[]) => {
    clear();
    setItems(next);
  };
  const move = (index: number, delta: number) => {
    const next = [...items];
    const [item] = next.splice(index, 1);
    next.splice(index + delta, 0, item);
    update(next);
  };

  return (
    <form
      className="flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        run(
          () => setTypeAttributes(typeId, items.map((item) => ({ attribute_definition_id: item.definition.id, is_required: item.is_required }))),
          "Caractéristiques enregistrées",
        );
      }}
    >
      <FormSection
        split
        title="Caractéristiques"
        description={
          <>
            Demandées à l&apos;ajout d&apos;un équipement de ce type, dans cet ordre. Elles se créent dans l&apos;onglet{" "}
            <Link href="/admin/catalogue/caracteristiques" className="text-anchor">
              Caractéristiques
            </Link>
            .
          </>
        }
        className="border-t border-border pt-8 lg:first:border-t lg:first:pt-8"
      >
        {items.length === 0 ? (
          <p className="text-muted-foreground">Aucune caractéristique : seuls la marque, le modèle et le numéro de série seront demandés.</p>
        ) : (
          <ol className="-mx-4 divide-y divide-border border-y border-border sm:mx-0">
            {items.map((item, index) => (
              <li key={item.definition.id} className="flex flex-col gap-1 px-4 py-3 sm:px-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <RowTitle>{item.definition.label}</RowTitle>
                    <RowMeta>{describe(item.definition)}</RowMeta>
                  </div>
                  <span className="flex shrink-0">
                    <Button variant="ghost" size="icon" aria-label={`Monter ${item.definition.label}`} isDisabled={pending || index === 0} onPress={() => move(index, -1)}>
                      <ArrowUp aria-hidden="true" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Descendre ${item.definition.label}`}
                      isDisabled={pending || index === items.length - 1}
                      onPress={() => move(index, 1)}
                    >
                      <ArrowDown aria-hidden="true" />
                    </Button>
                    <Button
                      variant="destructive"
                      size="icon"
                      isDisabled={pending}
                      aria-label={`Retirer ${item.definition.label}`}
                      onPress={() => update(items.filter((_, at) => at !== index))}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </span>
                </div>
                <Checkbox
                  isSelected={item.is_required}
                  isDisabled={pending}
                  onChange={(is_required) => update(items.map((other, at) => (at === index ? { ...other, is_required } : other)))}
                >
                  Obligatoire
                </Checkbox>
              </li>
            ))}
          </ol>
        )}

        {available.length > 0 ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            <div className="flex-1">
              <SelectField
                label="Ajouter une caractéristique"
                value={adding}
                onChange={setAdding}
                placeholder="Choisir"
                options={available.map((definition) => ({ value: definition.id, label: `${definition.label} (${definition.code})` }))}
              />
            </div>
            <Button
              variant="outline"
              size="touch"
              isDisabled={pending || !adding}
              onPress={() => {
                const definition = definitions.find((candidate) => candidate.id === adding);
                if (definition) update([...items, { definition, is_required: false }]);
                setAdding("");
              }}
            >
              Ajouter
            </Button>
          </div>
        ) : null}
      </FormSection>

      <div className="flex flex-col gap-3 lg:pl-82">
        <ActionNotes offline={offline} what="enregistrer" message={message} />
        <div className="flex flex-col gap-3 sm:flex-row">
          <Button type="submit" isDisabled={busy || !changed} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer les caractéristiques"}
          </Button>
          {changed ? (
            <Button variant="ghost" isDisabled={pending} onPress={() => update(initial)}>
              Annuler les changements
            </Button>
          ) : null}
        </div>
      </div>
    </form>
  );
}
