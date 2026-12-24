"use client";

import { useRef, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Sheet } from "@/components/ui/sheet";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { removeTechnicianPhoto, setTechnicianPhoto } from "@/lib/technician/photo-actions";
import { compressPhoto } from "@/lib/photo-compression";

// Photo de profil du technicien : facultative ; les restaurateurs servis la voient sur leur demande (sinon vos
// initiales). Dans le fronton du profil : toucher l'avatar ouvre le panneau. En ligne seulement.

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

  const avatar = (
    <Avatar firstName={firstName} lastName={lastName} src={hasPhoto ? `/bff/technicien/photo?v=${version}` : null} size="xl" />
  );

  return (
    <>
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
      <Sheet
        label="Photo de profil"
        triggerClassName="flex shrink-0 cursor-pointer flex-col items-center gap-1 rounded-md text-sm font-semibold hover:underline"
        row={
          <>
            {avatar}
            <span>
              {hasPhoto ? "Changer" : "Photo"}
              <span className="sr-only">{hasPhoto ? " ma photo de profil" : " de profil : ajouter"}</span>
            </span>
          </>
        }
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-center gap-4">
            {avatar}
            <p className="max-w-prose text-sm text-muted-foreground">
              {hasPhoto
                ? "Les restaurateurs que vous servez voient cette photo sur leur demande."
                : "Facultatif : une photo de vous aide le restaurateur à vous reconnaître. Sans photo, vos initiales sont affichées."}
            </p>
          </div>
          <ActionNotes offline={offline} what="envoyer une photo" message={message} />
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button size="touch" isDisabled={busy} isPending={pending} onPress={() => fileInput.current?.click()}>
              {pending ? "Envoi…" : hasPhoto ? "Remplacer la photo" : "Choisir une photo"}
            </Button>
            {hasPhoto ? (
              <Button
                variant="destructive"
                size="touch"
                isDisabled={busy}
                onPress={() => run(() => removeTechnicianPhoto(), "Photo retirée")}
              >
                Retirer la photo
              </Button>
            ) : null}
          </div>
        </div>
      </Sheet>
    </>
  );
}
