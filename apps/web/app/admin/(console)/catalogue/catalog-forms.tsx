"use client";

import Link from "next/link";
import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/field";
import { createCategory, createType, updateCategory } from "@/lib/admin/catalog-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Formulaires de A30 : catégories (modifier, ajouter une sous-catégorie) et nouveau type de produit.
// En ligne seulement (ADR 0013) ; l'API valide et audite, ses erreurs par champ s'affichent sous les champs.

type Row = { id: string; name: string; position: number; is_active: boolean; depth: number; root: boolean };

/** Retrait selon la profondeur dans l'arbre (classes fixes de l'échelle d'espacement). */
const INDENT = ["", "pl-4", "pl-8", "pl-12"];

const toPosition = (text: string) => {
  const value = Number.parseInt(text, 10);
  return Number.isFinite(value) ? Math.min(10000, Math.max(0, value)) : 0;
};

export function CategoryRow({ category, typesHref }: { category: Row; typesHref: string }) {
  const { run, clear, pending, offline, message, fields, busy } = useOnlineAction();
  const [mode, setMode] = useState<"view" | "edit" | "child">("view");
  const [name, setName] = useState(category.name);
  const [position, setPosition] = useState(String(category.position));
  const [active, setActive] = useState(category.is_active);
  const [childName, setChildName] = useState("");
  const toggle = (next: "edit" | "child") => {
    clear();
    setMode(mode === next ? "view" : next);
  };

  return (
    <li className={`flex flex-col gap-3 py-3 ${INDENT[Math.min(category.depth, INDENT.length - 1)]}`}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <p className={category.is_active ? (category.root ? "font-semibold" : "font-medium") : "font-medium text-muted-foreground"}>
          <Link href={typesHref} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline" aria-label={`Types de la catégorie ${category.name}`}>
            {category.name}
          </Link>
          {category.is_active ? null : <span className="text-sm font-normal"> · désactivée</span>}
        </p>
        <span className="flex gap-1">
          <Button variant="ghost" size="touch" aria-expanded={mode === "child"} aria-label={`Ajouter une sous-catégorie à ${category.name}`} onPress={() => toggle("child")}>
            Ajouter
          </Button>
          <Button variant="ghost" size="touch" aria-expanded={mode === "edit"} aria-label={`Modifier ${category.name}`} onPress={() => toggle("edit")}>
            {mode === "edit" ? "Fermer" : "Modifier"}
          </Button>
        </span>
      </div>
      {mode === "edit" ? (
        <form
          className="flex flex-col gap-4 border-l-2 border-border pl-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => updateCategory(category.id, { name, position: toPosition(position), is_active: active }), "Catégorie enregistrée", () => setMode("view"));
          }}
        >
          <TextField label="Nom" isRequired maxLength={100} value={name} onChange={setName} errorMessage={fields.name} />
          <TextField label="Position" type="number" inputMode="numeric" description="Ordre d'affichage parmi ses voisines (0 en premier)." value={position} onChange={setPosition} errorMessage={fields.position} />
          <Checkbox isSelected={active} onChange={setActive}>
            Active (ses sous-catégories et types restent proposés)
          </Checkbox>
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" size="touch" className="sm:self-start" isDisabled={busy || !name.trim()}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </form>
      ) : null}
      {mode === "child" ? (
        <form
          className="flex flex-col gap-4 border-l-2 border-border pl-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => createCategory({ parent_id: category.id, name: childName, position: 0 }), "Catégorie ajoutée", () => {
              setChildName("");
              setMode("view");
            });
          }}
        >
          <TextField label={`Nouvelle sous-catégorie de « ${category.name} »`} isRequired maxLength={100} value={childName} onChange={setChildName} errorMessage={fields.name} />
          <ActionNotes offline={offline} what="ajouter" message={message} />
          <Button type="submit" size="touch" className="sm:self-start" isDisabled={busy || !childName.trim()}>
            {pending ? "Ajout…" : "Ajouter la catégorie"}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function NewType({ categories, defaultCategory }: { categories: { value: string; label: string }[]; defaultCategory: string | null }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [categoryId, setCategoryId] = useState(defaultCategory ?? "");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");

  if (!open)
    return (
      <Button variant="outline" size="touch" className="w-full sm:w-auto sm:self-start" onPress={() => setOpen(true)}>
        Ajouter un type
      </Button>
    );
  return (
    <form
      className="flex flex-col gap-4 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => createType({ category_id: categoryId, name, description }), "Type ajouté", () => {
          setName("");
          setDescription("");
          setOpen(false);
        });
      }}
    >
      <SelectField label="Catégorie" value={categoryId} onChange={setCategoryId} placeholder="Choisir une catégorie" options={categories} error={fields.category_id} />
      <TextField label="Nom du type" isRequired maxLength={150} value={name} onChange={setName} errorMessage={fields.name} description="Par exemple « Four mixte »." />
      <TextField label="Description" optional multiline maxLength={1000} value={description} onChange={setDescription} errorMessage={fields.description} />
      <ActionNotes offline={offline} what="ajouter" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy || !name.trim() || !categoryId}>
          {pending ? "Ajout…" : "Ajouter le type"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
