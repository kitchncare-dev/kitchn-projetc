"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { TextField } from "@/components/ui/field";
import { decideDocument } from "@/lib/admin/technician-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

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
        className="md:w-80 md:shrink-0"
        onSubmit={(event) => {
          event.preventDefault();
          run(() => decideDocument(documentId, "reject", reason), "Justificatif refusé", () => setRejecting(false));
        }}
      >
        <Confirm
          title="Refuser ce justificatif ?"
          actions={
            <>
              <Button type="submit" variant="danger" isDisabled={busy || !reason.trim()} isPending={pending}>
                {pending ? "Envoi…" : "Refuser"}
              </Button>
              <Button
                variant="outline"
                isDisabled={pending}
                onPress={() => {
                  clear();
                  setRejecting(false);
                }}
              >
                Retour
              </Button>
            </>
          }
        >
          <TextField label={`Motif du refus : ${label}`} description="Envoyé au technicien." multiline maxLength={1000} isRequired value={reason} onChange={setReason} />
          <ActionNotes offline={offline} what="décider" message={message} />
        </Confirm>
      </form>
    );

  return (
    <div className="flex shrink-0 flex-col gap-2">
      <div className={cn("flex flex-wrap gap-3", !canAccept && "max-md:-ml-4.5")}>
        {canAccept ? (
          <Button
            variant="outline"
            aria-label={`Accepter ${label}`}
            isDisabled={busy}
            onPress={() => run(() => decideDocument(documentId, "accept", ""), "Justificatif accepté")}
          >
            Accepter
          </Button>
        ) : null}
        {canReject ? (
          <Button
            variant="destructive"
            aria-label={`Refuser ${label}`}
            isDisabled={busy}
            onPress={() => {
              clear();
              setRejecting(true);
            }}
          >
            Refuser
          </Button>
        ) : null}
      </div>
      <ActionNotes offline={offline} what="décider" message={message} />
    </div>
  );
}
