"use client";

import Link from "next/link";
import { Pencil, Plus, X } from "lucide-react";
import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { insetClass } from "@/components/ui/confirm";
import { TextField } from "@/components/ui/field";
import { createCategory, createType, updateCategory } from "@/lib/admin/catalog-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

// Formulaires de A30 : catégories (modifier, ajouter une sous-catégorie) et nouveau type de produit.
// En ligne seulement (ADR 0013) ; l'API valide et audite, ses erreurs par champ s'affichent sous les champs.

type Row = { id: string; name: string; position: number; is_active: boolean; depth: number; root: boolean };

/** Retrait selon la profondeur dans l'arbre (classes fixes de l'échelle d'espacement). */
const INDENT = ["pl-4 sm:pl-0", "pl-8 sm:pl-4", "pl-12 sm:pl-8", "pl-16 sm:pl-12"];

const toPosition = (text: string) => {
  const value = Number.parseInt(text, 10);
  return Number.isFinite(value) ? Math.min(10000, Math.max(0, value)) : 0;
};

export function CategoryRow({ category, current, typesHref }: { category: Row; current: boolean; typesHref: string }) {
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
    <li className="flex flex-col gap-3 py-1">
      <div className={cn("flex items-center justify-between gap-2 pr-1 sm:pr-0", INDENT[Math.min(category.depth, INDENT.length - 1)])}>
        <Link
          href={typesHref}
          aria-current={current ? "true" : undefined}
          aria-label={`Types de la catégorie ${category.name}${category.is_active ? "" : ", désactivée"}`}
          className={cn(
            "inline-flex min-h-11 min-w-0 flex-1 items-center break-words underline-offset-4 hover:underline aria-current:underline aria-current:decoration-2",
            category.root || current ? "font-semibold" : "font-medium",
            !category.is_active && "text-muted-foreground",
          )}
        >
          {category.name}
          {category.is_active ? null : <span className="pl-2 text-sm font-normal">désactivée</span>}
        </Link>
        <span className="flex shrink-0">
          <Button variant="ghost" size="icon" aria-expanded={mode === "child"} aria-label={`Ajouter une sous-catégorie à ${category.name}`} onPress={() => toggle("child")}>
            <Plus aria-hidden="true" />
          </Button>
          <Button variant="ghost" size="icon" aria-expanded={mode === "edit"} aria-label={mode === "edit" ? `Fermer ${category.name}` : `Modifier ${category.name}`} onPress={() => toggle("edit")}>
            {mode === "edit" ? <X aria-hidden="true" /> : <Pencil aria-hidden="true" />}
          </Button>
        </span>
      </div>
      {mode === "edit" ? (
        <form
          className={cn(insetClass, "mx-4 mb-3 sm:mx-0")}
          onSubmit={(event) => {
            event.preventDefault();
            run(() => updateCategory(category.id, { name, position: toPosition(position), is_active: active }), "Catégorie enregistrée", () => setMode("view"));
          }}
        >
          <TextField label="Nom" isRequired maxLength={100} value={name} onChange={setName} errorMessage={fields.name} />
          <TextField label="Position" type="number" inputMode="numeric" description="0 en premier." value={position} onChange={setPosition} errorMessage={fields.position} />
          <Checkbox isSelected={active} onChange={setActive}>
            Active (ses sous-catégories et types restent proposés)
          </Checkbox>
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" className="sm:self-start" isDisabled={busy || !name.trim()} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </form>
      ) : null}
      {mode === "child" ? (
        <form
          className={cn(insetClass, "mx-4 mb-3 sm:mx-0")}
          onSubmit={(event) => {
            event.preventDefault();
            run(() => createCategory({ parent_id: category.id, name: childName, position: 0 }), "Catégorie ajoutée", () => {
              setChildName("");
              setMode("view");
            });
          }}
        >
          <TextField label={`Nouvelle sous-catégorie de « ${category.name} »`} isRequired maxLength={100} value={childName} onChange={setChildName} errorMessage={fields.name} />
          <ActionNotes offline={offline} what="ajouter" message={message} />
          <Button type="submit" className="sm:self-start" isDisabled={busy || !childName.trim()} isPending={pending}>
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
        run(() => createType({ category_id: categoryId, name, description }), "Type ajouté", () => {
          setName("");
          setDescription("");
          setOpen(false);
        });
      }}
    >
      <SelectField label="Catégorie" value={categoryId} onChange={setCategoryId} placeholder="Choisir une catégorie" options={categories} error={fields.category_id} />
      <TextField label="Nom du type" isRequired maxLength={150} value={name} onChange={setName} errorMessage={fields.name} />
      <TextField label="Description" optional multiline maxLength={1000} value={description} onChange={setDescription} errorMessage={fields.description} />
      <ActionNotes offline={offline} what="ajouter" message={message} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" isDisabled={busy || !name.trim() || !categoryId} isPending={pending}>
          {pending ? "Ajout…" : "Ajouter le type"}
        </Button>
        <Button variant="outline" isDisabled={pending} onPress={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
