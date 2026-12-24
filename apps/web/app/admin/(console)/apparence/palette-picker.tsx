"use client";

import { useEffect, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/components/ui/choice-card";
import { updateSitePalette } from "@/lib/admin/appearance-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { DEFAULT_PALETTE, PALETTES, isPaletteId, type PaletteId } from "@/lib/theme/palettes";

// Choix de la palette de tout le site. La palette sélectionnée s'affiche tout de suite sur cette page (essai) ;
// elle ne s'applique aux autres visiteurs qu'une fois enregistrée. En ligne seulement (ADR 0013).

function show(palette: PaletteId) {
  if (palette === DEFAULT_PALETTE) document.documentElement.removeAttribute("data-palette");
  else document.documentElement.setAttribute("data-palette", palette);
}

export function PalettePicker({ saved }: { saved: PaletteId }) {
  const [selected, setSelected] = useState<PaletteId>(saved);
  const { run, pending, offline, message, busy } = useOnlineAction();
  const changed = selected !== saved;

  // Essai : la page prend la palette sélectionnée ; en quittant sans enregistrer, on revient à celle du site.
  useEffect(() => {
    show(selected);
  }, [selected]);
  useEffect(() => () => show(saved), [saved]);

  return (
    <form
      className="flex flex-col gap-8"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => updateSitePalette(selected), "Palette enregistrée pour tout le site");
      }}
    >
      <fieldset className="flex flex-col gap-3">
        <legend className="text-lg font-semibold">Palette</legend>
        <p className="text-sm text-muted-foreground">
          S&apos;applique à tout le site, pour tous les visiteurs : restaurateurs, techniciens et administration.
        </p>
        {PALETTES.map((palette) => (
          <ChoiceCard
            key={palette.id}
            name="palette"
            value={palette.id}
            checked={selected === palette.id}
            onChange={(value) => {
              if (isPaletteId(value)) setSelected(value);
            }}
          >
            <span className="flex items-center gap-4">
              <span aria-hidden="true" className="flex shrink-0 overflow-hidden rounded-full border border-border">
                {palette.swatches.map((color, index) => (
                  <span key={index} className="size-6" style={{ backgroundColor: color }} />
                ))}
              </span>
              <span className="min-w-0">
                <span className="block font-medium">
                  {palette.name}
                  {palette.id === saved ? <span className="text-muted-foreground"> · en vigueur</span> : null}
                </span>
                <span className="block text-sm text-muted-foreground">{palette.description}</span>
              </span>
            </span>
          </ChoiceCard>
        ))}
      </fieldset>
      <ActionNotes offline={offline} what="enregistrer" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy || !changed} isPending={pending}>
          {pending ? "Enregistrement…" : "Enregistrer pour tout le site"}
        </Button>
        {changed ? (
          <Button variant="ghost" size="touch" isDisabled={pending} onPress={() => setSelected(saved)}>
            Annuler
          </Button>
        ) : null}
      </div>
    </form>
  );
}
