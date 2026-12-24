"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { assignRole, removeRole } from "@/lib/admin/account-actions";
import { platformRoleLabel } from "@/lib/admin/accounts";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Rôles plateforme d'un compte (A11, F03) : attribuer ou retirer, avec confirmation du retrait. L'API refuse
// le retrait du dernier super-administrateur et ses propres rôles ; son message s'affiche ici.

type Role = { id: string; code: string };

export function RolesPanel({ userId, current, available }: { userId: string; current: Role[]; available: Role[] }) {
  const { run, clear, pending, offline, message, busy } = useOnlineAction();
  const [roleId, setRoleId] = useState("");
  const [removing, setRemoving] = useState<Role | null>(null);
  const assignable = available.filter((role) => !current.some((held) => held.id === role.id));

  return (
    <div className="flex flex-col gap-6">
      {current.length === 0 ? (
        <p className="text-muted-foreground">Aucun rôle plateforme.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {current.map((role) => (
            <li key={role.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="font-medium">{platformRoleLabel(role.code)}</span>
              {removing?.id === role.id ? (
                <span className="flex flex-col gap-2 sm:flex-row">
                  <Button
                    size="touch"
                    variant="destructive"
                    isDisabled={busy}
                    onPress={() => run(() => removeRole(userId, role.id), "Rôle retiré", () => setRemoving(null))}
                   isPending={pending}>
                    {pending ? "Envoi…" : `Retirer : ${platformRoleLabel(role.code)}`}
                  </Button>
                  <Button
                    size="touch"
                    variant="outline"
                    isDisabled={pending}
                    onPress={() => {
                      clear();
                      setRemoving(null);
                    }}
                  >
                    Garder
                  </Button>
                </span>
              ) : (
                <Button
                  size="touch"
                  variant="ghost"
                  className="self-start text-destructive"
                  isDisabled={busy}
                  aria-label={`Retirer le rôle ${platformRoleLabel(role.code)}`}
                  onPress={() => {
                    clear();
                    setRemoving(role);
                  }}
                >
                  Retirer
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {assignable.length > 0 ? (
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (!roleId) return;
            setRemoving(null);
            run(() => assignRole(userId, roleId), "Rôle attribué", () => setRoleId(""));
          }}
        >
          <div className="flex-1">
            <SelectField
              label="Attribuer un rôle"
              value={roleId}
              onChange={(value) => {
                clear();
                setRoleId(value);
              }}
              placeholder="Choisir un rôle"
              options={assignable.map((role) => ({ value: role.id, label: platformRoleLabel(role.code) }))}
            />
          </div>
          <Button type="submit" size="touch" variant="outline" isDisabled={busy || !roleId}>
            Attribuer
          </Button>
        </form>
      ) : null}

      <ActionNotes offline={offline} what="modifier les rôles" message={message} />
    </div>
  );
}
