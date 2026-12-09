"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/field";
import type { AdminBrand } from "@/lib/admin/catalog";
import { createBrand, setBrandTypes, updateBrand } from "@/lib/admin/catalog-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// A32 : marques (F08). Modifier le nom ou l'état ; « Types associés » : les types pour lesquels la marque est
// suggérée à l'ajout d'un équipement (l'ensemble complet est envoyé). En ligne seulement (ADR 0013).

type TypeOption = { id: string; name: string; group: string };

function BrandRow({ brand, types }: { brand: AdminBrand; types: TypeOption[] }) {
  const { run, clear, pending, offline, message, fields, busy } = useOnlineAction();
  const [mode, setMode] = useState<"view" | "edit" | "types">("view");
  const [name, setName] = useState(brand.name);
  const [active, setActive] = useState(brand.is_active);
  const initial = brand.equipment_types.map((type) => type.id);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(initial));
  const [filter, setFilter] = useState("");
  const changed = selected.size !== initial.length || initial.some((typeId) => !selected.has(typeId));
  const needle = filter.trim().toLocaleLowerCase("fr");
  const visible = types.filter((type) => !needle || `${type.name} ${type.group}`.toLocaleLowerCase("fr").includes(needle) || selected.has(type.id));
  const groups = [...new Set(visible.map((type) => type.group))];
  const toggle = (next: "edit" | "types") => {
    clear();
    setMode(mode === next ? "view" : next);
  };

  return (
    <li className="flex flex-col gap-4 py-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className={brand.is_active ? "font-medium" : "font-medium text-muted-foreground"}>
            {brand.name}
            {brand.is_active ? null : <span className="text-sm font-normal"> · désactivée</span>}
          </p>
          <p className="text-sm text-muted-foreground">
            {brand.equipment_types.length === 0
              ? "Suggérée pour aucun type"
              : `Suggérée pour : ${brand.equipment_types.map((type) => type.name).join(", ")}`}
          </p>
        </div>
        <span className="flex shrink-0 gap-1">
          <Button variant="ghost" size="touch" aria-expanded={mode === "types"} aria-label={`Types associés à ${brand.name}`} onPress={() => toggle("types")}>
            Types
          </Button>
          <Button variant="ghost" size="touch" aria-expanded={mode === "edit"} aria-label={`Modifier ${brand.name}`} onPress={() => toggle("edit")}>
            {mode === "edit" ? "Fermer" : "Modifier"}
          </Button>
        </span>
      </div>
      {mode === "edit" ? (
        <form
          className="flex flex-col gap-4 border-l-2 border-border pl-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => updateBrand(brand.id, { name, is_active: active }), "Marque enregistrée", () => setMode("view"));
          }}
        >
          <TextField label="Nom" isRequired maxLength={100} value={name} onChange={setName} errorMessage={fields.name} />
          <Checkbox isSelected={active} onChange={setActive}>
            Active (proposée à l&apos;ajout d&apos;un équipement)
          </Checkbox>
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" size="touch" className="sm:self-start" isDisabled={busy || !name.trim()} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </form>
      ) : null}
      {mode === "types" ? (
        <form
          className="flex flex-col gap-4 border-l-2 border-border pl-4"
          onSubmit={(event) => {
            event.preventDefault();
            run(() => setBrandTypes(brand.id, [...selected]), "Types associés enregistrés", () => setMode("view"));
          }}
        >
          <TextField label="Filtrer les types" value={filter} onChange={setFilter} description={`${selected.size} type${selected.size > 1 ? "s" : ""} coché${selected.size > 1 ? "s" : ""}.`} />
          {groups.length === 0 ? <p className="text-muted-foreground">Aucun type ne correspond.</p> : null}
          {groups.map((group) => (
            <fieldset key={group} className="flex flex-col gap-1">
              <legend className="mb-1 text-sm font-medium text-muted-foreground">{group}</legend>
              {visible
                .filter((type) => type.group === group)
                .map((type) => (
                  <Checkbox
                    key={type.id}
                    isSelected={selected.has(type.id)}
                    isDisabled={pending}
                    onChange={(on) =>
                      setSelected((previous) => {
                        const next = new Set(previous);
                        if (on) next.add(type.id);
                        else next.delete(type.id);
                        return next;
                      })
                    }
                  >
                    {type.name}
                  </Checkbox>
                ))}
            </fieldset>
          ))}
          <ActionNotes offline={offline} what="enregistrer" message={message} />
          <Button type="submit" size="touch" className="sm:self-start" isDisabled={busy || !changed} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer les types"}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function BrandList({ brands, types }: { brands: AdminBrand[]; types: TypeOption[] }) {
  return (
    <ul className="divide-y divide-border border-y border-border">
      {brands.map((brand) => (
        <BrandRow key={`${brand.id}-${brand.name}-${brand.is_active}-${brand.equipment_types.map((type) => type.id).join(",")}`} brand={brand} types={types} />
      ))}
    </ul>
  );
}

export function NewBrand() {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [name, setName] = useState("");
  return (
    <form
      className="flex flex-col gap-2 sm:flex-row sm:items-start"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => createBrand(name), "Marque ajoutée", () => setName(""));
      }}
    >
      <div className="flex flex-1 flex-col gap-2">
        <TextField label="Nouvelle marque" maxLength={100} value={name} onChange={setName} errorMessage={fields.name} />
        <ActionNotes offline={offline} what="ajouter" message={message} />
      </div>
      <Button type="submit" variant="outline" size="touch" className="sm:mt-7" isDisabled={busy || !name.trim()} isPending={pending}>
        {pending ? "Ajout…" : "Ajouter"}
      </Button>
    </form>
  );
}
