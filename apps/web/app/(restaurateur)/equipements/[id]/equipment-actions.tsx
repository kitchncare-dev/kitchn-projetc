"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Archive, FolderInput } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { SelectField } from "@/components/customer/select-field";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { archiveEquipment, restoreEquipment } from "@/lib/customer/equipment-actions";
import { moveEquipment } from "@/lib/customer/equipment-detail-actions";
import {
  EQUIPMENT_ARCHIVE_KIND,
  EQUIPMENT_RESTORE_KIND,
  type ArchiveVariables,
} from "@/lib/customer/equipment-outbox";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { enqueue } from "@/lib/offline/outbox";

// Déplacer, archiver, restaurer (R12). Archiver se confirme ; hors ligne, archiver et restaurer partent dans la
// file des équipements (comme sur R10) ; déplacer se fait en ligne.

type Step = "move" | "archive" | null;

export function EquipmentActions({
  ownerId,
  equipmentId,
  name,
  version,
  libraryId,
  libraries,
  canMove,
  canArchive,
  canRestore,
}: {
  ownerId: string;
  equipmentId: string;
  name: string;
  version: number;
  libraryId: string;
  libraries: { id: string; label: string }[];
  canMove: boolean;
  canArchive: boolean;
  canRestore: boolean;
}) {
  const router = useRouter();
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [step, setStep] = useState<Step>(null);
  const [target, setTarget] = useState("");
  const targets = libraries.filter((library) => library.id !== libraryId);

  function setArchived(archive: boolean) {
    if (!offline) {
      run(() => (archive ? archiveEquipment(equipmentId) : restoreEquipment(equipmentId)), archive ? "Équipement archivé" : "Équipement restauré", () => setStep(null));
      return;
    }
    void enqueue<ArchiveVariables>({
      kind: archive ? EQUIPMENT_ARCHIVE_KIND : EQUIPMENT_RESTORE_KIND,
      ownerId,
      variables: { equipmentId },
      fileIds: [],
      label: `${archive ? "Archivage" : "Restauration"} : ${name}`,
    }).then(() => {
      toast({ tone: "info", title: archive ? "Archivage en attente d'envoi" : "Restauration en attente d'envoi" });
      setStep(null);
      router.push("/equipements");
    });
  }

  if (step === "move")
    return (
      <div className="flex max-w-xl flex-col gap-4 rounded-xl bg-muted p-4 sm:p-5">
        <SelectField
          label="Bibliothèque"
          value={target}
          onChange={setTarget}
          placeholder="Choisir"
          options={targets.map((library) => ({ value: library.id, label: library.label }))}
        />
        <ActionNotes offline={offline} what="déplacer l'équipement" message={message} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            size="touch"
            isDisabled={busy || !target}
            onPress={() => run(() => moveEquipment(equipmentId, target, version), "Équipement déplacé", () => setStep(null))}
           isPending={pending}>
            {pending ? "Envoi…" : "Déplacer"}
          </Button>
          <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setStep(null)}>
            Retour
          </Button>
        </div>
      </div>
    );

  if (step === "archive")
    return (
      <div className="flex max-w-xl flex-col gap-4 rounded-xl bg-muted p-4 sm:p-5">
        <p className="font-heading text-xl font-bold">Archiver cet équipement ?</p>
        <ActionNotes offline={false} what="" message={message} />
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button variant="danger" size="touch" isDisabled={pending} onPress={() => setArchived(true)} isPending={pending}>
            {pending ? "Envoi…" : "Archiver"}
          </Button>
          <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setStep(null)}>
            Retour
          </Button>
        </div>
      </div>
    );

  if (!canMove && !canArchive && !canRestore) return null;
  return (
    <div className="flex flex-col gap-2 border-t border-border pt-4">
      <ActionNotes offline={false} what="" message={message} />
      <div className="flex flex-wrap gap-3">
        {canRestore ? (
          <Button variant="outline" isDisabled={pending} onPress={() => setArchived(false)} isPending={pending}>
            {pending ? "Envoi…" : "Restaurer"}
          </Button>
        ) : null}
        {canMove && targets.length > 0 ? (
          <Button variant="secondary" isDisabled={offline} onPress={() => setStep("move")}>
            <FolderInput aria-hidden="true" />
            Changer de bibliothèque
          </Button>
        ) : null}
        {canArchive ? (
          <Button variant="destructive" onPress={() => setStep("archive")}>
            <Archive aria-hidden="true" />
            Archiver
          </Button>
        ) : null}
      </div>
    </div>
  );
}
