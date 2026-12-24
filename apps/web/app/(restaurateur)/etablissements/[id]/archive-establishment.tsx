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
      <Button variant="ghost" size="touch" className="-ml-4 self-start px-4 text-destructive" onPress={() => setConfirming(true)}>
        Archiver l&apos;établissement
      </Button>
    );
  return (
    <div className="flex flex-col gap-3 border-t border-border pt-4">
      <p className="font-medium">Archiver cet établissement ?</p>
      <ActionNotes offline={offline} what="archiver" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button
          variant="destructive"
          size="touch"
          isDisabled={busy}
          onPress={() => run(() => archiveEstablishment(establishmentId), "Établissement archivé", () => router.push("/etablissements"))}
         isPending={pending}>
          {pending ? "Envoi…" : "Archiver"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setConfirming(false)}>
          Retour
        </Button>
      </div>
    </div>
  );
}
