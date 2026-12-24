"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  changeMemberRole,
  revokeMember,
  setDelegatedPermissions,
} from "@/lib/customer/organization-actions";
import { CUSTOMER_ROLES, PERMISSION_LABEL, type Member, type MemberPermissions } from "@/lib/customer/organization";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { roleLabel } from "@/lib/session/labels";

// Un membre (R30) : nom, adresse, rôle ; « Gérer » ouvre le rôle, les droits délégués et le retrait.
// Confirmé en ligne : ces changements touchent les droits d'une autre personne.

export function MemberRow({
  member,
  isSelf,
  canManage,
  permissions,
}: {
  member: Member;
  isSelf: boolean;
  canManage: boolean;
  permissions: MemberPermissions | null;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState(member.role);
  const [delegated, setDelegated] = useState(permissions?.delegated_permissions ?? []);
  const [confirmRevoke, setConfirmRevoke] = useState(false);
  const name = `${member.first_name} ${member.last_name}`;
  const delegable = permissions?.delegable_permissions ?? [];
  const rightsChanged =
    delegated.length !== (permissions?.delegated_permissions.length ?? 0) ||
    delegated.some((code) => !permissions?.delegated_permissions.includes(code));

  return (
    <li className="flex flex-col gap-3 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium">
            {name}
            {isSelf ? <span className="font-normal text-muted-foreground"> (vous)</span> : null}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {roleLabel(member.role)} · {member.email}
          </p>
        </div>
        {canManage && !isSelf ? (
          <Button variant="ghost" size="touch" className="shrink-0" aria-expanded={open} aria-label={`${open ? "Fermer" : "Gérer"} ${name}`} onPress={() => setOpen(!open)}>
            {open ? "Fermer" : "Gérer"}
          </Button>
        ) : null}
      </div>

      {open ? (
        <div className="flex flex-col gap-4 border-l-2 border-border pl-4">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="flex-1">
              <SelectField
                label="Rôle"
                value={role}
                onChange={setRole}
                options={CUSTOMER_ROLES.map((value) => ({ value, label: roleLabel(value) }))}
              />
            </div>
            <Button
              variant="outline"
              size="touch"
              isDisabled={busy || role === member.role}
              onPress={() => run(() => changeMemberRole(member.user_id, role), "Rôle changé")}
            >
              Changer
            </Button>
          </div>

          {delegable.length > 0 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-medium">Droits en plus</legend>
              {delegable.map((code) => (
                <Checkbox
                  key={code}
                  isSelected={delegated.includes(code)}
                  onChange={(selected) =>
                    setDelegated((current) => (selected ? [...current, code] : current.filter((item) => item !== code)))
                  }
                >
                  {PERMISSION_LABEL[code] ?? code}
                </Checkbox>
              ))}
              <Button
                variant="outline"
                size="touch"
                className="self-start"
                isDisabled={busy || !rightsChanged}
                onPress={() => run(() => setDelegatedPermissions(member.user_id, delegated), "Droits enregistrés")}
              >
                Enregistrer les droits
              </Button>
            </fieldset>
          ) : null}

          {confirmRevoke ? (
            <div className="flex flex-col gap-2">
              <p className="font-medium">Retirer {name} de l&apos;organisation ?</p>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Button variant="destructive" size="touch" isDisabled={busy} onPress={() => run(() => revokeMember(member.user_id), "Membre retiré")} isPending={pending}>
                  {pending ? "Envoi…" : "Retirer"}
                </Button>
                <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirmRevoke(false)}>
                  Retour
                </Button>
              </div>
            </div>
          ) : (
            <Button variant="ghost" size="touch" className="-ml-4 self-start px-4 text-destructive" onPress={() => setConfirmRevoke(true)}>
              Retirer de l&apos;organisation
            </Button>
          )}
          <ActionNotes offline={offline} what="changer les droits" message={message} />
        </div>
      ) : null}
    </li>
  );
}
