"use client";

import { useRef, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { removeTechnicianPhoto, setTechnicianPhoto } from "@/lib/technician/photo-actions";
import { compressPhoto } from "@/lib/photo-compression";

// Photo de profil du technicien : facultative ; les restaurateurs servis la voient sur leur demande (sinon vos
// initiales). En ligne seulement.

export function PhotoSection({ firstName, lastName, hasPhoto }: { firstName: string; lastName: string; hasPhoto: boolean }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const fileInput = useRef<HTMLInputElement>(null);
  // Change à chaque envoi réussi : l'image est relue (la route BFF n'est jamais mise en cache)
  const [version, setVersion] = useState(0);

  function upload(file: File) {
    // Compression dans l'action : l'indicateur d'envoi la couvre
    run(async () => {
      const data = new FormData();
      data.set("file", await compressPhoto(file));
      return setTechnicianPhoto(data);
    }, hasPhoto ? "Photo remplacée" : "Photo ajoutée", () => setVersion((current) => current + 1));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <Avatar firstName={firstName} lastName={lastName} src={hasPhoto ? `/bff/technicien/photo?v=${version}` : null} size="xl" />
        <p className="max-w-prose text-sm text-muted-foreground">
          {hasPhoto
            ? "Les restaurateurs que vous servez voient cette photo sur leur demande."
            : "Facultatif : une photo de vous aide le restaurateur à vous reconnaître. Sans photo, vos initiales sont affichées."}
        </p>
      </div>
      {/* Champ natif masqué : son bouton serait en anglais selon le navigateur. */}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) upload(file);
        }}
      />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="outline" size="touch" isDisabled={busy} isPending={pending} onPress={() => fileInput.current?.click()}>
          {pending ? "Envoi…" : hasPhoto ? "Remplacer la photo" : "Ajouter une photo"}
        </Button>
        {hasPhoto ? (
          <Button
            variant="ghost"
            size="touch"
            className="text-destructive"
            isDisabled={busy}
            onPress={() => run(() => removeTechnicianPhoto(), "Photo retirée")}
          >
            Retirer la photo
          </Button>
        ) : null}
      </div>
      <ActionNotes offline={offline} what="envoyer une photo" message={message} />
    </div>
  );
}
