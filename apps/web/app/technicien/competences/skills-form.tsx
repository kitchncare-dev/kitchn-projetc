"use client";

import { useMemo, useState, type FormEvent } from "react";

import { useReplacementSave } from "@/components/technician/use-replacement-save";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldLegend, FieldSet, TextField } from "@/components/ui/field";
import { saveSkills, type SkillsInput } from "@/lib/technician/coverage-actions";
import { SKILLS_KIND } from "@/lib/technician/coverage-outbox";

// T03 : compétences du technicien. Une catégorie cochée couvre ses sous-catégories et leurs types (règle de
// l'API, rappelée ici pour l'affichage) ; les types précis complètent en dehors des catégories cochées.

export type CategoryNode = { id: string; name: string; thermal_class: string; children: CategoryNode[] };
export type CatalogType = { id: string; name: string; category_id: string };

function descendants(node: CategoryNode): string[] {
  return node.children.flatMap((child) => [child.id, ...descendants(child)]);
}

export function SkillsForm({
  ownerId,
  tree,
  types,
  initial,
  locked,
}: {
  locked: boolean;
  ownerId: string;
  tree: CategoryNode[];
  types: CatalogType[];
  initial: SkillsInput;
}) {
  const { save, saving, queued } = useReplacementSave<SkillsInput>({
    kind: SKILLS_KIND,
    ownerId,
    label: "Compétences",
    success: "Compétences enregistrées",
    send: saveSkills,
  });
  const start = queued?.variables ?? initial;
  const [categories, setCategories] = useState(() => new Set(start.category_ids));
  const [typeIds, setTypeIds] = useState(() => new Set(start.equipment_type_ids));
  const [filter, setFilter] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Catégories couvertes par une catégorie parente cochée.
  const covered = useMemo(() => {
    const set = new Set<string>();
    const walk = (node: CategoryNode) => {
      if (categories.has(node.id)) descendants(node).forEach((id) => set.add(id));
      node.children.forEach(walk);
    };
    tree.forEach(walk);
    return set;
  }, [categories, tree]);
  const isCovered = (categoryId: string) => categories.has(categoryId) || covered.has(categoryId);

  const remaining = types.filter((type) => !isCovered(type.category_id));
  const needle = filter.trim().toLocaleLowerCase("fr");
  const shown = remaining
    .filter((type) => typeIds.has(type.id) || !needle || type.name.toLocaleLowerCase("fr").includes(needle))
    .sort((a, b) => Number(typeIds.has(b.id)) - Number(typeIds.has(a.id)) || a.name.localeCompare(b.name, "fr"));
  const nothing = categories.size === 0 && typeIds.size === 0;

  function toggle<T>(set: Set<T>, value: T, on: boolean) {
    const next = new Set(set);
    if (on) next.add(value);
    else next.delete(value);
    return next;
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    // Les catégories et types déjà couverts par une catégorie cochée ne sont pas envoyés.
    const failure = await save({
      category_ids: [...categories].filter((id) => !covered.has(id)),
      equipment_type_ids: [...typeIds].filter((id) => {
        const type = types.find((item) => item.id === id);
        return !type || !isCovered(type.category_id);
      }),
    });
    if (failure) setError(failure.message);
  }

  function renderNode(node: CategoryNode, depth: number) {
    const inherited = covered.has(node.id);
    return (
      <li key={node.id} className={depth > 0 ? "pl-8" : undefined}>
        <Checkbox
          isSelected={inherited || categories.has(node.id)}
          isDisabled={locked || inherited}
          onChange={(on) => setCategories((set) => toggle(set, node.id, on))}
        >
          {node.name}
          {inherited ? <span className="block text-sm text-muted-foreground">Compris dans la famille cochée</span> : null}
        </Checkbox>
        {node.children.length > 0 ? <ul>{node.children.map((child) => renderNode(child, depth + 1))}</ul> : null}
      </li>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-10" noValidate>
      {queued ? (
        <p role="status" className="border-l-2 border-primary pl-3 text-sm">
          {queued.failed
            ? `Envoi refusé : ${queued.error ?? "vérifiez vos choix et enregistrez de nouveau."}`
            : "En attente d'envoi : vos derniers choix partiront dès le retour du réseau."}
        </p>
      ) : null}

      <FieldSet>
        <FieldLegend>Catégories</FieldLegend>
        <p className="text-sm text-muted-foreground">
          Cochez une famille entière si vous intervenez sur tous ses équipements.
        </p>
        {tree.length === 0 ? (
          <p className="text-muted-foreground">Le catalogue est vide pour le moment.</p>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2">
            {tree.map((root) => (
              <ul key={root.id} className="border-t border-border pt-2">
                {renderNode(root, 0)}
              </ul>
            ))}
          </div>
        )}
      </FieldSet>

      <FieldSet>
        <FieldLegend>Types d&apos;équipement précis</FieldLegend>
        <p className="text-sm text-muted-foreground">
          {remaining.length === 0
            ? "Tous les types du catalogue sont couverts par vos catégories."
            : "Pour un équipement que vous maîtrisez en dehors des catégories cochées."}
        </p>
        {remaining.length > 0 ? (
          <>
            <TextField label="Rechercher un type" type="search" value={filter} onChange={setFilter} />
            {shown.length === 0 ? (
              <p className="text-muted-foreground">Aucun type ne correspond à « {filter.trim()} ».</p>
            ) : (
              <ul className="divide-y divide-border border-y border-border">
                {shown.map((type) => (
                  <li key={type.id} className="py-1">
                    <Checkbox
                      isSelected={typeIds.has(type.id)}
                      isDisabled={locked}
                      onChange={(on) => setTypeIds((set) => toggle(set, type.id, on))}
                    >
                      {type.name}
                    </Checkbox>
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : null}
      </FieldSet>

      <div className="flex flex-col gap-3">
        {error ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        ) : null}
        {nothing ? (
          <p className="text-sm text-muted-foreground">
            Sans compétence, aucune demande ne vous est proposée.
          </p>
        ) : null}
        {locked ? null : <Button type="submit" size="touch" className="w-full sm:w-auto" isDisabled={saving}>
          {saving ? "Enregistrement…" : "Enregistrer"}
        </Button>}
      </div>
    </form>
  );
}
