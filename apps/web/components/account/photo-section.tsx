"use client";

import { useRef } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { MyAvatar, refreshMyPhoto } from "@/components/space/my-avatar";
import { Button } from "@/components/ui/button";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { removeProfilePhoto, setProfilePhoto, type PhotoOwner } from "@/lib/account/photo-actions";
import { compressPhoto } from "@/lib/photo-compression";

// Photo de profil, facultative (« Mon compte » et profil technicien) : dans l'en-tête à la place des initiales. Celle
// d'un technicien est vue des restaurateurs servis, sur leur demande. En ligne seulement.

export function PhotoSection({
  firstName,
  lastName,
  hasPhoto,
  owner,
}: {
  firstName: string;
  lastName: string;
  hasPhoto: boolean;
  owner: PhotoOwner;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const fileInput = useRef<HTMLInputElement>(null);

  function upload(file: File) {
    // Compression dans l'action : l'indicateur d'envoi la couvre
    run(async () => {
      const data = new FormData();
      data.set("file", await compressPhoto(file));
      return setProfilePhoto(owner, data);
    }, hasPhoto ? "Photo remplacée" : "Photo ajoutée", refreshMyPhoto);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-4">
        <MyAvatar firstName={firstName} lastName={lastName} hasPhoto={hasPhoto} size="xl" />
        <p className="max-w-prose text-sm text-muted-foreground">
          {owner === "account"
            ? "Facultatif. Elle remplace vos initiales en haut de vos écrans ; vous seul la voyez."
            : hasPhoto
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
            onPress={() => run(() => removeProfilePhoto(owner), "Photo retirée")}
          >
            Retirer la photo
          </Button>
        ) : null}
      </div>
      <ActionNotes offline={offline} what="envoyer une photo" message={message} />
    </div>
  );
}
