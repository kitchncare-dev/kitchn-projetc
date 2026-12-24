"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { archiveEstablishment } from "@/lib/customer/establishment-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Archiver un établissement (R21) : confirmation, puis retour à la liste. L'API refuse s'il reste une demande en
// cours ; son message s'affiche.

export function ArchiveEstablishment({ establishmentId }: { establishmentId: string }) {
  const router = useRouter();
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [confirming, setConfirming] = useState(false);

  if (!confirming)
    return (
      <Button variant="destructive" className="-ml-4 self-start" onPress={() => setConfirming(true)}>
        Archiver l&apos;établissement
      </Button>
    );
  return (
    <div className="flex flex-col gap-4 rounded-xl bg-muted p-4">
      <p className="font-heading text-lg font-bold">Archiver cet établissement ?</p>
      <ActionNotes offline={offline} what="archiver" message={message} />
      <div className="flex flex-wrap gap-2">
        <Button
          variant="danger"
          isDisabled={busy}
          onPress={() => run(() => archiveEstablishment(establishmentId), "Établissement archivé", () => router.push("/etablissements"))}
         isPending={pending}>
          {pending ? "Envoi…" : "Archiver"}
        </Button>
        <Button variant="outline" isDisabled={pending} onPress={() => setConfirming(false)}>
          Retour
        </Button>
      </div>
    </div>
  );
}
