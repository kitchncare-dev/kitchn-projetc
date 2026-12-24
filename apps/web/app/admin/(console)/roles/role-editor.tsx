"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { insetClass } from "@/components/ui/confirm";
import { setRolePermissions } from "@/lib/admin/account-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

// Permissions d'un rôle (A14, F03) : l'ensemble complet est envoyé à l'enregistrement. En ligne seulement
// (ADR 0013) ; l'API refuse SUPER_ADMIN et les codes inconnus, et audite chaque changement.

type Permission = { code: string; description: string | null };

const GROUPS: { title: string; match: (code: string) => boolean }[] = [
  { title: "Administration", match: (code) => code.startsWith("admin:") },
  { title: "Organisations", match: (code) => !code.startsWith("admin:") },
];

export function RoleEditor({ roleId, roleName, current, catalog }: { roleId: string; roleName: string; current: string[]; catalog: Permission[] }) {
  const { run, clear, pending, offline, message, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set(current));
  const changed = selected.size !== current.length || current.some((code) => !selected.has(code));
  const close = () => {
    clear();
    setSelected(new Set(current));
    setOpen(false);
  };

  if (!open) {
    return (
      <Button variant="outline" className="absolute top-4 right-4 sm:right-3" isDisabled={busy} onPress={() => setOpen(true)} aria-label={`Modifier les permissions : ${roleName}`}>
        Modifier
      </Button>
    );
  }

  return (
    <form
      className={cn(insetClass, "mt-2 gap-6")}
      onSubmit={(event) => {
        event.preventDefault();
        run(() => setRolePermissions(roleId, [...selected]), "Permissions enregistrées", () => setOpen(false));
      }}
    >
      {GROUPS.map((group) => {
        const items = catalog.filter((permission) => group.match(permission.code));
        if (items.length === 0) return null;
        return (
          <fieldset key={group.title} className="grid gap-1 lg:grid-cols-2 lg:gap-x-8">
            <legend className="mb-2 font-semibold">{group.title}</legend>
            {items.map((permission) => (
              <Checkbox
                key={permission.code}
                isSelected={selected.has(permission.code)}
                isDisabled={pending}
                onChange={(on) => {
                  clear();
                  setSelected((previous) => {
                    const next = new Set(previous);
                    if (on) next.add(permission.code);
                    else next.delete(permission.code);
                    return next;
                  });
                }}
              >
                <span className="block">{permission.description ?? permission.code}</span>
                <span className="block text-sm text-muted-foreground">{permission.code}</span>
              </Checkbox>
            ))}
          </fieldset>
        );
      })}
      <ActionNotes offline={offline} what="enregistrer" message={message} />
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button type="submit" isDisabled={busy || !changed} isPending={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
        <Button variant="outline" isDisabled={pending} onPress={close}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
