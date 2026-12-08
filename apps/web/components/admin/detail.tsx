import type { ReactNode } from "react";

// Blocs des fiches de l'administration (A11, A13) : sections titrées et lignes « libellé / valeur ».

export function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-border border-y border-border">
      {rows.map(([term, value]) => (
        <div key={term} className="flex flex-col gap-1 py-3 sm:flex-row sm:gap-4">
          <dt className="text-sm text-muted-foreground sm:w-40 sm:shrink-0">{term}</dt>
          <dd className="min-w-0 break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Nombre affiché d'une liste tronquée par l'API (« 100 affichés sur 240 »). */
export function shownOf(shown: number, total: number) {
  return total > shown ? `${shown} affichés sur ${total}` : null;
}
