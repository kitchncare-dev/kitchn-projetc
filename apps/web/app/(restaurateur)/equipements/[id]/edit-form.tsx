"use client";

import { useState } from "react";
import { Pencil } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { updateEquipment } from "@/lib/customer/equipment-detail-actions";
import type { EquipmentEditInput } from "@/lib/customer/equipment-detail";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// « Modifier » (R12) : nom, modèle, n° de série, emplacement, description. Enregistré en ligne avec la version
// lue ; une fiche changée entre-temps est relue et la modification est à refaire (message de l'API).

export function EditEquipment({ equipmentId, version, initial }: { equipmentId: string; version: number; initial: EquipmentEditInput }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const field = (key: keyof EquipmentEditInput) => ({
    value: values[key],
    onChange: (value: string) => setValues((current) => ({ ...current, [key]: value })),
  });

  if (!open)
    return (
      <Button variant="outline" className="self-start" onPress={() => { setValues(initial); setOpen(true); }}>
        <Pencil aria-hidden="true" />
        Modifier la fiche
      </Button>
    );
  return (
    <form
      className="flex max-w-2xl flex-col gap-4 rounded-xl bg-muted p-4 sm:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => updateEquipment(equipmentId, values, version), "Fiche enregistrée", () => setOpen(false));
      }}
    >
      <TextField label="Nom" optional maxLength={120} {...field("name")} />
      <TextField label="Modèle" optional maxLength={120} {...field("model")} />
      <TextField label="N° de série" optional maxLength={120} {...field("serial_number")} />
      <TextField label="Emplacement" optional maxLength={120} {...field("location_in_establishment")} />
      <TextField label="Description" optional multiline maxLength={2000} inputClassName="min-h-24" {...field("description")} />
      <ActionNotes offline={offline} what="enregistrer" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy} isPending={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={() => setOpen(false)}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
