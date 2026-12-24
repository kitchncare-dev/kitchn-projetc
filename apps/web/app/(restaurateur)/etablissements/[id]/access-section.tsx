"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { setEstablishmentAccess } from "@/lib/customer/establishment-actions";
import type { Member } from "@/lib/customer/organization";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { roleLabel } from "@/lib/session/labels";

// Accès des membres à un établissement (R21, F04) : cases des membres, enregistrées en une fois (la liste
// remplace l'ancienne). Confirmé en ligne : touche aux droits d'autres personnes.

export function AccessSection({
  establishmentId,
  members,
  granted,
}: {
  establishmentId: string;
  members: Member[];
  granted: string[];
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [selected, setSelected] = useState(granted);
  const changed = selected.length !== granted.length || selected.some((id) => !granted.includes(id));

  return (
    <div className="flex flex-col gap-4">
      <ul className="divide-y divide-border border-y border-border">
        {members.map((member) => (
          <li key={member.user_id} className="py-1">
            <Checkbox
              isSelected={selected.includes(member.user_id)}
              onChange={(on) =>
                setSelected((current) => (on ? [...current, member.user_id] : current.filter((id) => id !== member.user_id)))
              }
            >
              <span className="flex flex-col">
                <span>
                  {member.first_name} {member.last_name}
                </span>
                <span className="text-sm text-muted-foreground">{roleLabel(member.role)}</span>
              </span>
            </Checkbox>
          </li>
        ))}
      </ul>
      <ActionNotes offline={offline} what="changer les accès" message={message} />
      <Button
        variant="outline"
        size="touch"
        className="w-full sm:w-auto sm:self-start"
        isDisabled={busy || !changed}
        onPress={() => run(() => setEstablishmentAccess(establishmentId, selected), "Accès enregistrés")}
       isPending={pending}>
        {pending ? "Enregistrement…" : "Enregistrer les accès"}
      </Button>
    </div>
  );
}
