"use client";

import { useId, useState, type ReactNode } from "react";
import { Camera, FolderOpen, Video, X } from "lucide-react";
import { Button, Dialog, Heading, Modal, ModalOverlay } from "react-aria-components";

import { VIDEO_ACCEPT } from "@/lib/video-upload";

// Ajout d'une photo, d'une vidéo ou d'un document, le même partout : sur un écran tactile, une petite feuille propose
// l'appareil photo ou la galerie et les fichiers ; à la souris, le choix de fichier s'ouvre directement.
// Pourquoi deux champs : `capture` ouvre l'appareil photo sans jamais proposer la galerie, et sans `capture` certains
// téléphones Android n'ouvrent que la galerie. Un seul champ ne donne donc pas les deux choix sur tous les appareils.

const PHOTO = "image/*";

const TEXT = {
  photo: { title: "Ajouter une photo", capture: "Prendre une photo", icon: Camera, accept: PHOTO },
  video: { title: "Ajouter une vidéo", capture: "Filmer une vidéo", icon: Video, accept: "video/*" },
} as const;

const rowClass =
  "flex min-h-14 w-full cursor-pointer items-center gap-4 py-3 text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:px-2";

export function MediaPicker({
  kind = "photo",
  accept = kind === "video" ? VIDEO_ACCEPT : PHOTO,
  title = TEXT[kind].title,
  hint,
  multiple = false,
  camera = "environment",
  onFiles,
  children,
}: {
  kind?: "photo" | "video";
  /** Formats du choix dans la galerie ou les fichiers (ex. avec les PDF) ; la prise directe reste une photo ou une vidéo. */
  accept?: string;
  title?: string;
  /** Précision sous « Prendre » ou « Filmer » (durée maximale). */
  hint?: string;
  /** Plusieurs fichiers à la fois depuis la galerie ; une prise directe n'en donne qu'un. */
  multiple?: boolean;
  /** Caméra ouverte : arrière par défaut, avant pour un portrait. */
  camera?: "environment" | "user";
  onFiles: (files: File[]) => void;
  /** Déclencheur : reçoit la fonction à appeler à l'appui. */
  children: (open: () => void) => ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  const hintId = useId();
  const [capture, setCapture] = useState<HTMLInputElement | null>(null);
  const [library, setLibrary] = useState<HTMLInputElement | null>(null);
  const { capture: captureLabel, icon: CaptureIcon, accept: captureAccept } = TEXT[kind];

  function open() {
    if (window.matchMedia("(pointer: coarse)").matches) setOpen(true);
    else library?.click();
  }

  // Champ ouvert pendant l'appui (exigé par les navigateurs), puis feuille fermée
  function choose(input: HTMLInputElement | null) {
    input?.click();
    setOpen(false);
  }

  // Champs natifs masqués, toujours dans la page : le fichier arrive après la fermeture de la feuille
  const input = {
    type: "file",
    className: "sr-only",
    tabIndex: -1,
    "aria-hidden": true,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => {
      // Copie avant de vider le champ (qui vide aussi sa liste) : le même fichier peut être choisi de nouveau
      const files = Array.from(event.target.files ?? []);
      event.target.value = "";
      if (files.length > 0) onFiles(files);
    },
  } as const;

  return (
    <>
      <input ref={setCapture} {...input} accept={captureAccept} capture={camera} />
      <input ref={setLibrary} {...input} accept={accept} multiple={multiple} />
      {children(open)}
      <ModalOverlay
        isDismissable
        isOpen={isOpen}
        onOpenChange={setOpen}
        className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 data-[entering]:animate-in data-[entering]:fade-in data-[exiting]:animate-out data-[exiting]:fade-out sm:items-center sm:p-6"
      >
        <Modal className="w-full max-w-lg data-[entering]:animate-in data-[entering]:slide-in-from-bottom-4 data-[entering]:duration-200">
          <Dialog className="flex flex-col overflow-hidden rounded-t-xl bg-background shadow-md outline-none sm:rounded-xl">
            <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-6">
              <Heading slot="title" className="font-heading text-xl font-semibold">
                {title}
              </Heading>
              <Button
                onPress={() => setOpen(false)}
                aria-label="Fermer"
                className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <X aria-hidden="true" className="size-5" />
              </Button>
            </div>
            <ul className="divide-y divide-border px-4 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))] sm:px-6">
              <li>
                <Button
                  className={rowClass}
                  aria-describedby={hint ? hintId : undefined}
                  onPress={() => choose(capture)}
                >
                  <CaptureIcon aria-hidden="true" className="size-5 shrink-0" />
                  <span className="font-medium">{captureLabel}</span>
                </Button>
                {hint ? (
                  <p id={hintId} className="-mt-2 pb-3 pl-9 text-sm text-muted-foreground sm:pl-11">
                    {hint}
                  </p>
                ) : null}
              </li>
              <li>
                <Button className={rowClass} onPress={() => choose(library)}>
                  <FolderOpen aria-hidden="true" className="size-5 shrink-0" />
                  <span className="font-medium">Choisir dans la galerie ou les fichiers</span>
                </Button>
              </li>
            </ul>
          </Dialog>
        </Modal>
      </ModalOverlay>
    </>
  );
}
