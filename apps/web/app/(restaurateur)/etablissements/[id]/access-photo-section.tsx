"use client";

import { useRef, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { MediaPhoto } from "@/components/media/media-gallery";
import { Button } from "@/components/ui/button";
import { removeEstablishmentAccessPhoto, setEstablishmentAccessPhoto } from "@/lib/customer/establishment-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { compressPhoto } from "@/lib/photo-compression";

// Photo d'accès (R21) : facultative, pour aider le technicien à trouver le lieu (entrée, accueil, porte de service).
// En ligne seulement ; la photo figée dans une demande déjà envoyée reste visible du technicien.

export function AccessPhotoSection({
  establishmentId,
  hasPhoto,
  canUpdate,
}: {
  establishmentId: string;
  hasPhoto: boolean;
  canUpdate: boolean;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const fileInput = useRef<HTMLInputElement>(null);
  // Change à chaque envoi réussi : l'image est relue (la route BFF n'est jamais mise en cache)
  const [version, setVersion] = useState(0);
  const href = `/bff/etablissements/${encodeURIComponent(establishmentId)}/photo-acces?v=${version}`;

  function upload(file: File) {
    // Compression dans l'action : l'indicateur d'envoi la couvre
    run(async () => {
      const data = new FormData();
      data.set("file", await compressPhoto(file));
      return setEstablishmentAccessPhoto(establishmentId, data);
    }, hasPhoto ? "Photo remplacée" : "Photo ajoutée", () =>
      setVersion((current) => current + 1),
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {hasPhoto ? (
        <MediaPhoto
          key={href}
          item={{ src: href, kind: "image", name: "Photo pour trouver le lieu" }}
          caption="Photo pour trouver le lieu · Agrandir"
        />
      ) : (
        <p className="max-w-prose text-muted-foreground">
          {canUpdate
            ? "Facultatif : une photo de l'entrée, de l'accueil ou de la porte de service aide le technicien à trouver le lieu."
            : "Aucune photo."}
        </p>
      )}
      {canUpdate ? (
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
                onPress={() => run(() => removeEstablishmentAccessPhoto(establishmentId), "Photo retirée")}
              >
                Retirer la photo
              </Button>
            ) : null}
          </div>
          <ActionNotes offline={offline} what="envoyer une photo" message={message} />
        </>
      ) : null}
    </div>
  );
}
