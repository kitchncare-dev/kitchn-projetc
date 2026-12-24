"use client";

import { Pencil, X } from "lucide-react";
import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { insetClass } from "@/components/ui/confirm";
import { TextField } from "@/components/ui/field";
import { RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import type { AdminBrand } from "@/lib/admin/catalog";
import { createBrand, setBrandTypes, updateBrand } from "@/lib/admin/catalog-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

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
    <li className="flex flex-col gap-3 px-4 py-3 sm:px-3">
      <div className="flex items-start justify-between gap-3 sm:items-center">
        <div className="flex min-w-0 flex-col gap-1">
          <RowTitle className={brand.is_active ? undefined : "text-muted-foreground"}>{brand.name}</RowTitle>
          <RowMeta>
            {brand.equipment_types.length === 0
              ? "Suggérée pour aucun type"
              : `Suggérée pour : ${brand.equipment_types.map((type) => type.name).join(", ")}`}
          </RowMeta>
          {brand.is_active ? null : <Status tone="off">Désactivée</Status>}
        </div>
        <span className="flex shrink-0">
          <Button variant="ghost" aria-expanded={mode === "types"} aria-label={`Types associés à ${brand.name}`} onPress={() => toggle("types")}>
            {mode === "types" ? "Fermer" : "Types"}
          </Button>
          <Button variant="ghost" size="icon" aria-expanded={mode === "edit"} aria-label={mode === "edit" ? `Fermer ${brand.name}` : `Modifier ${brand.name}`} onPress={() => toggle("edit")}>
            {mode === "edit" ? <X aria-hidden="true" /> : <Pencil aria-hidden="true" />}
          </Button>
        </span>
      </div>
      {mode === "edit" ? (
        <form
          className={cn(insetClass, "mb-2")}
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
          <Button type="submit" className="sm:self-start" isDisabled={busy || !name.trim()} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer"}
          </Button>
        </form>
      ) : null}
      {mode === "types" ? (
        <form
          className={cn(insetClass, "mb-2")}
          onSubmit={(event) => {
            event.preventDefault();
            run(() => setBrandTypes(brand.id, [...selected]), "Types associés enregistrés", () => setMode("view"));
          }}
        >
          <TextField label="Filtrer les types" value={filter} onChange={setFilter} description={`${selected.size} type${selected.size > 1 ? "s" : ""} coché${selected.size > 1 ? "s" : ""}.`} />
          {groups.length === 0 ? <p className="text-muted-foreground">Aucun type ne correspond.</p> : null}
          {groups.map((group) => (
            <fieldset key={group} className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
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
          <Button type="submit" className="sm:self-start" isDisabled={busy || !changed} isPending={pending}>
            {pending ? "Enregistrement…" : "Enregistrer les types"}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

export function BrandList({ brands, types }: { brands: AdminBrand[]; types: TypeOption[] }) {
  return (
    <RowList>
      {brands.map((brand) => (
        <BrandRow key={`${brand.id}-${brand.name}-${brand.is_active}-${brand.equipment_types.map((type) => type.id).join(",")}`} brand={brand} types={types} />
      ))}
    </RowList>
  );
}

export function NewBrand() {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [name, setName] = useState("");
  return (
    <form
      className="flex max-w-2xl flex-col gap-3 sm:flex-row sm:items-start"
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
