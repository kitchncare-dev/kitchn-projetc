"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { decideDocument } from "@/lib/admin/technician-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Accepter ou refuser un justificatif (A21), selon `allowed_actions`. Refus : motif envoyé au technicien.

export function DocumentActions({ documentId, label, actions }: { documentId: string; label: string; actions: string[] }) {
  const { run, clear, pending, offline, message, busy } = useOnlineAction();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState("");
  const canAccept = actions.includes("accept");
  const canReject = actions.includes("reject");
  if (!canAccept && !canReject) return null;

  if (rejecting)
    return (
      <form
        className="flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => decideDocument(documentId, "reject", reason), "Justificatif refusé", () => setRejecting(false));
        }}
      >
        <TextField label={`Motif du refus : ${label}`} description="Envoyé au technicien." multiline maxLength={1000} isRequired value={reason} onChange={setReason} />
        <ActionNotes offline={offline} what="décider" message={message} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" variant="destructive" size="touch" isDisabled={busy || !reason.trim()} isPending={pending}>
            {pending ? "Envoi…" : "Refuser"}
          </Button>
          <Button variant="outline" size="touch" isDisabled={pending} onPress={() => { clear(); setRejecting(false); }}>
            Retour
          </Button>
        </div>
      </form>
    );

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {canAccept ? (
          <Button variant="outline" size="touch" aria-label={`Accepter ${label}`} isDisabled={busy} onPress={() => run(() => decideDocument(documentId, "accept", ""), "Justificatif accepté")}>
            Accepter
          </Button>
        ) : null}
        {canReject ? (
          <Button variant="ghost" size="touch" className="text-destructive" aria-label={`Refuser ${label}`} isDisabled={busy} onPress={() => { clear(); setRejecting(true); }}>
            Refuser
          </Button>
        ) : null}
      </div>
      <ActionNotes offline={offline} what="décider" message={message} />
    </div>
  );
}
