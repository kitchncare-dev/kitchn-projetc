"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { setSuspension } from "@/lib/admin/account-actions";
import { REASON_MAX, REASON_MIN } from "@/lib/admin/accounts";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Suspendre ou réactiver un compte ou une organisation (A11, A13) : confirmation avec motif obligatoire,
// écrit dans le journal d'audit. En ligne seulement (ADR 0013) ; l'API refuse les cas interdits.

const COPY = {
  user: {
    suspend: { label: "Suspendre le compte", effect: "Ses sessions sont fermées et il ne peut plus se connecter.", done: "Compte suspendu" },
    reactivate: { label: "Réactiver le compte", effect: "Il pourra se reconnecter.", done: "Compte réactivé" },
  },
  organization: {
    suspend: { label: "Suspendre l'organisation", effect: "Ses membres ne peuvent plus que consulter ses données.", done: "Organisation suspendue" },
    reactivate: { label: "Réactiver l'organisation", effect: "Ses membres retrouvent leurs droits.", done: "Organisation réactivée" },
  },
} as const;

export function SuspensionPanel({ kind, id, suspended }: { kind: "user" | "organization"; id: string; suspended: boolean }) {
  const { run, clear, pending, offline, message, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const action = suspended ? "reactivate" : "suspend";
  const copy = COPY[kind][action];
  const close = () => {
    clear();
    setReason("");
    setOpen(false);
  };

  if (!open) {
    return (
      <div className="flex flex-col gap-2">
        <Button
          size="touch"
          variant={suspended ? "default" : "outline"}
          className={suspended ? "self-start" : "self-start text-destructive"}
          isDisabled={busy}
          onPress={() => setOpen(true)}
        >
          {copy.label}
        </Button>
        <ActionNotes offline={offline} what="agir" message={null} />
      </div>
    );
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => setSuspension(kind, id, action, reason), copy.done, close);
      }}
    >
      <div>
        <p className="font-medium">{copy.label} ?</p>
        <p className="text-sm text-muted-foreground">{copy.effect}</p>
      </div>
      <TextField
        label="Motif"
        description="Conservé dans le journal d'audit."
        multiline
        maxLength={REASON_MAX}
        isRequired
        value={reason}
        onChange={setReason}
      />
      <ActionNotes offline={offline} what="agir" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          type="submit"
          size="touch"
          variant={suspended ? "default" : "destructive"}
          isDisabled={busy || reason.trim().length < REASON_MIN}
        >
          {pending ? "Envoi…" : "Confirmer"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={close}>
          Retour
        </Button>
      </div>
    </form>
  );
}
