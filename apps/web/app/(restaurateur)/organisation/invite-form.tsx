"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { inviteMember } from "@/lib/customer/organization-actions";
import { CUSTOMER_ROLES } from "@/lib/customer/organization";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { roleLabel } from "@/lib/session/labels";

// Inviter un membre (R30) : adresse e-mail et rôle. Confirmé en ligne : l'invité reçoit un e-mail (ADR 0013).

export function InviteForm() {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<string>("CUSTOMER_EMPLOYEE");

  if (!open)
    return (
      <Button variant="outline" size="touch" className="w-full sm:w-auto sm:self-start" onPress={() => setOpen(true)}>
        Inviter un membre
      </Button>
    );
  return (
    <form
      className="flex flex-col gap-4 border-t border-border pt-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => inviteMember(email, role), "Invitation envoyée", () => {
          setEmail("");
          setOpen(false);
        });
      }}
    >
      <TextField label="Adresse e-mail" type="email" isRequired autoComplete="off" maxLength={254} value={email} onChange={setEmail} />
      <SelectField label="Rôle" value={role} onChange={setRole} options={CUSTOMER_ROLES.map((value) => ({ value, label: roleLabel(value) }))} />
      <ActionNotes offline={offline} what="inviter" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy || !email.includes("@")} isPending={pending}>
          {pending ? "Envoi…" : "Inviter"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
