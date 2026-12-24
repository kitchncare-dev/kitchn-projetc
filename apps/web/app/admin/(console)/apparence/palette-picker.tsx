"use client";

import { useEffect, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { VersionActions } from "@/components/admin/settings-form";
import { ChoiceCard, choiceListClass } from "@/components/ui/choice-card";
import { FormSection } from "@/components/ui/form-section";
import { Status } from "@/components/ui/status";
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
      <FormSection
        split
        title="Teinte de l'émail"
        description="Couleur du bandeau et des boutons d'action. Cette page montre la teinte choisie avant de l'enregistrer."
      >
        <fieldset>
          <legend className="sr-only">Teinte de l&apos;émail</legend>
          <div className={choiceListClass}>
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
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{palette.name}</span>
                    <span className="block text-sm text-muted-foreground">{palette.description}</span>
                    {palette.id === saved ? (
                      <Status tone="done" className="mt-1">
                        En vigueur
                      </Status>
                    ) : null}
                  </span>
                  {/* Un fronton en miniature : l'émail, sa touche et son arête. */}
                  <span
                    aria-hidden="true"
                    className="flex h-12 w-20 shrink-0 items-end justify-end rounded-md p-2"
                    style={{ backgroundColor: palette.swatches[0] }}
                  >
                    <span
                      className="h-3.5 w-8 rounded-[2px] border-b-2"
                      style={{ backgroundColor: palette.swatches[1], borderColor: palette.swatches[2] }}
                    />
                  </span>
                </span>
              </ChoiceCard>
            ))}
          </div>
        </fieldset>
      </FormSection>
      <VersionActions
        notice="S'applique à tout le site, pour tous les visiteurs : restaurateurs, techniciens et administration."
        changed={changed}
        busy={busy}
        pending={pending}
        label="Enregistrer pour tout le site"
        notes={<ActionNotes offline={offline} what="enregistrer" message={message} />}
        onReset={() => setSelected(saved)}
      />
    </form>
  );
}
