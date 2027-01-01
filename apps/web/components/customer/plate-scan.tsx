"use client";

import { useRef } from "react";
import { LoaderCircle, ScanLine, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { MediaPicker } from "@/components/ui/media-picker";
import type { PlateDetail } from "@/lib/plate/plate-merge";
import type { PlateScan } from "@/lib/plate/use-plate-scan";

// Plaque signalétique (F32, ADR 0030) : bouton de scan, état de la lecture, valeur proposée sous un champ déjà rempli.

export const PLATE_HINT = "Lu sur la plaque, à vérifier.";

const MESSAGE: Record<Exclude<PlateScan["status"], "idle">, string> = {
  reading: "Lecture de la plaque… Continuez, les champs se rempliront.",
  read: "Plaque lue : vérifiez les valeurs proposées.",
  empty: "Rien de lisible sur cette photo. Remplissez les champs à la main, ou reprenez la photo de plus près.",
  offline: "Hors ligne : la photo sera jointe à la fiche. La lecture se relance ensuite depuis la fiche.",
  unavailable: "La lecture est indisponible pour le moment : remplissez les champs à la main.",
  limit: "Trop de plaques lues en une heure : remplissez les champs à la main, ou réessayez plus tard.",
  invalid: "Choisissez une photo (JPEG, PNG, WebP ou HEIC) de 10 Mo au plus.",
};

export function PlateButton({
  label,
  variant = "outline",
  onFile,
}: {
  label: string;
  variant?: "default" | "outline";
  onFile: (file: File) => void;
}) {
  return (
    <MediaPicker title="Photographier la plaque" hint="De près, bien à plat, sans reflet." onFiles={([file]) => onFile(file)}>
      {(open) => (
        <Button type="button" variant={variant} size="touch" className="w-full sm:w-auto sm:self-start" onPress={open}>
          <ScanLine aria-hidden="true" data-icon="inline-start" />
          {label}
        </Button>
      )}
    </MediaPicker>
  );
}

export function PlateStatus({ plate, onRetake }: { plate: PlateScan; onRetake: (file: File) => void }) {
  if (plate.status === "idle") return null;
  const reading = plate.status === "reading";
  return (
    <div className="flex flex-col gap-3 border-b border-border pb-4">
      <div className="flex items-start justify-between gap-3">
        <p role="status" className="flex min-h-11 items-center gap-3">
          {reading ? (
            <LoaderCircle aria-hidden="true" className="size-5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none" />
          ) : (
            <ScanLine aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
          )}
          <span>{MESSAGE[plate.status]}</span>
        </p>
        <Button type="button" variant="ghost" size="icon-lg" className="size-11 shrink-0" aria-label="Retirer la photo de la plaque" onPress={plate.clear}>
          <X aria-hidden="true" />
        </Button>
      </div>
      {reading ? null : <PlateButton label="Reprendre la photo" onFile={onRetake} />}
    </div>
  );
}

/** Valeur lue, sous un champ que la personne a déjà rempli : jamais remplacé sans son accord. */
export function PlateSuggestion({ label, value, onUse }: { label: string; value: string | undefined; onUse: (value: string) => void }) {
  if (!value) return null;
  return (
    <div className="-mt-2 flex flex-wrap items-center justify-between gap-x-3">
      <p className="min-w-0 text-sm break-words text-muted-foreground">
        Lu sur la plaque : <span className="font-medium text-foreground">{value}</span>
      </p>
      <Button type="button" variant="ghost" size="lg" className="min-h-11" aria-label={`Utiliser ${value} (${label})`} onPress={() => onUse(value)}>
        Utiliser
      </Button>
    </div>
  );
}

/** Tension, gaz, poids… : tout ce que la plaque dit d'autre, à corriger ou à retirer. */
export function PlateDetails({ details, onChange }: { details: PlateDetail[]; onChange: (details: PlateDetail[]) => void }) {
  const title = useRef<HTMLParagraphElement>(null);
  if (details.length === 0) return null;
  return (
    <div role="group" aria-labelledby="plate-details" className="flex flex-col gap-4 border-t border-border pt-4">
      <div>
        <p id="plate-details" ref={title} tabIndex={-1} className="font-medium outline-none">
          Informations de la plaque
        </p>
        <p className="text-sm text-muted-foreground">Utiles au technicien. Corrigez-les, ou retirez celles qui ne servent pas.</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {details.map(({ label, value }, index) => (
          <div key={label} className="flex items-end gap-1">
            <TextField
              className="min-w-0 flex-1"
              label={label}
              maxLength={100}
              value={value}
              onChange={(next) => onChange(details.map((item, i) => (i === index ? { label, value: next } : item)))}
            />
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              className="size-12 shrink-0"
              aria-label={`Retirer ${label}`}
              onPress={() => {
                title.current?.focus();
                onChange(details.filter((_, i) => i !== index));
              }}
            >
              <X aria-hidden="true" />
            </Button>
          </div>
        ))}
      </div>
    </div>
  );
}
