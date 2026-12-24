import type { ReactNode } from "react";

import { Panel } from "@/components/ui/panel";

// Blocs des fiches de l'administration (A11, A13, A21).

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Panel id={id} title={title}>
      {children}
    </Panel>
  );
}

/** Nombre affiché d'une liste tronquée par l'API (« 100 affichés sur 240 »). */
export function shownOf(shown: number, total: number) {
  return total > shown ? `${shown} affichés sur ${total}` : null;
}
