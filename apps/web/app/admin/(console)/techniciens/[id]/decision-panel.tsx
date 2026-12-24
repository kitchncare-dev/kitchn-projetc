"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { decideTechnician } from "@/lib/admin/technician-actions";
import { DECISIONS } from "@/lib/admin/technicians";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Décisions sur un dossier (A21) : seulement celles de `allowed_actions`. Chacune se confirme, avec le motif
// envoyé au technicien quand il est exigé. Confirmé en ligne : le technicien est prévenu (ADR 0013).

const ORDER = ["start_review", "accept", "reinstate", "request_changes", "suspend", "refuse"];
/** Action principale de la zone (une seule) ; les autres en contour, le refus et la suspension en rouge. */
const PRIMARY = new Set(["start_review", "accept", "reinstate"]);
const DESTRUCTIVE = new Set(["refuse", "suspend"]);

export function DecisionPanel({ profileId, actions }: { profileId: string; actions: string[] }) {
  const { run, clear, pending, offline, message, busy } = useOnlineAction();
  const [chosen, setChosen] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const available = ORDER.filter((action) => actions.includes(action));
  // Un refus de l'API ne vaut que pour l'action qui l'a provoqué : on l'efface en changeant d'action.
  const choose = (action: string | null) => {
    clear();
    setReason("");
    setChosen(action);
  };

  if (chosen) {
    const decision = DECISIONS[chosen];
    const missing = decision.reason === "required" && reason.trim().length === 0;
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => decideTechnician(profileId, chosen, reason), decision.done, () => {
            setChosen(null);
            setReason("");
          });
        }}
      >
        <p className="font-medium">{decision.label} ?</p>
        {decision.reason === "none" ? null : (
          <TextField
            label="Motif"
            optional={decision.reason === "optional"}
            description="Envoyé au technicien."
            multiline
            maxLength={1000}
            isRequired={decision.reason === "required"}
            value={reason}
            onChange={setReason}
          />
        )}
        <ActionNotes offline={offline} what="décider" message={message} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" size="touch" variant={DESTRUCTIVE.has(chosen) ? "destructive" : "default"} isDisabled={busy || missing} isPending={pending}>
            {pending ? "Envoi…" : `Confirmer`}
          </Button>
          <Button variant="outline" size="touch" isDisabled={pending} onPress={() => choose(null)}>
            Retour
          </Button>
        </div>
      </form>
    );
  }

  if (available.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap">
        {available.map((action) => (
          <Button
            key={action}
            size="touch"
            variant={PRIMARY.has(action) ? "default" : DESTRUCTIVE.has(action) ? "ghost" : "outline"}
            className={DESTRUCTIVE.has(action) ? "text-destructive" : undefined}
            isDisabled={busy}
            onPress={() => choose(action)}
          >
            {DECISIONS[action]?.label ?? action}
          </Button>
        ))}
      </div>
      <ActionNotes offline={offline} what="décider" message={message} />
    </div>
  );
}
