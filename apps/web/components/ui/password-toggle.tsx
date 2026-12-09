"use client";

import { Eye, EyeOff } from "lucide-react";

/** Bouton « Afficher le mot de passe », placé à droite du champ (prop `addon` de TextField). */
export function PasswordToggle({ visible, onToggle }: { visible: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={visible}
      aria-label={visible ? "Masquer le mot de passe" : "Afficher le mot de passe"}
      className="absolute inset-y-1 right-1 flex w-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {visible ? (
        <EyeOff aria-hidden="true" className="size-5" />
      ) : (
        <Eye aria-hidden="true" className="size-5" />
      )}
    </button>
  );
}
