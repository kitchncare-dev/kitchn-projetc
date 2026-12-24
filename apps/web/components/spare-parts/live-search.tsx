"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LocateFixed } from "lucide-react";

import { chipClass } from "@/components/ui/filter-chips";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { SearchField } from "@/components/ui/search-field";
import { useIsOffline } from "@/lib/offline/connection";
import { cn } from "@/lib/utils";

// Recherche au fil de la frappe (demande du propriétaire, 2026-12-23) : sans bouton « Rechercher ». L'adresse de la page
// (`?q=`, `?tri=proche`) suit 300 ms après la dernière frappe, ou tout de suite avec la touche Rechercher du clavier ;
// les résultats (`children`) sont rendus par le serveur et restent affichés, estompés, en attendant les suivants.

const DEBOUNCE_MS = 300;
const MAX_LENGTH = 100;

export function LiveSearch({
  q,
  label,
  nearest,
  head,
  children,
}: {
  /** Recherche appliquée aux résultats affichés. */
  q: string;
  label: string;
  /** Filtre « Les plus proches de moi » ; absent : pas de filtre. `available` : un point de départ est connu. */
  nearest?: { active: boolean; available: boolean };
  /** Page dont chercher est la raison d'être : la barre de recherche est dans le fronton. Absent : recherche dans un bloc. */
  head?: { title: string; meta?: ReactNode; tabs?: ReactNode };
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [text, setText] = useState(q);
  const [sent, setSent] = useState(q);
  const active = nearest?.active ?? false;
  // Appliqué tout de suite sur la puce, sans attendre les résultats
  const [near, setNear] = useState(active);
  const [seen, setSeen] = useState({ q, active });
  const timer = useRef<number | null>(null);

  // Recherche changée ailleurs que dans ce champ (« Voir toutes les pièces ») : la saisie suit
  if (!pending && (q !== seen.q || active !== seen.active)) {
    setSeen({ q, active });
    setNear(active);
    if (q !== sent) {
      setSent(q);
      setText(q);
    }
  }

  const cancelTimer = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancelTimer, []);

  function apply(value: string, nearestFirst: boolean) {
    cancelTimer();
    const next = value.trim().slice(0, MAX_LENGTH);
    if (offline || (next === sent && nearestFirst === near)) return;
    setSent(next);
    setNear(nearestFirst);
    const params = new URLSearchParams();
    if (next) params.set("q", next);
    if (nearestFirst) params.set("tri", "proche");
    const search = params.toString();
    startTransition(() => router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false }));
  }

  const field = (
    <SearchField
      className="on-page w-full max-w-2xl"
      label={label}
      placeholder="Nom, marque ou référence"
      alwaysOpen
      maxLength={MAX_LENGTH}
      autoComplete="off"
      value={text}
      onChange={(value) => {
        setText(value);
        cancelTimer();
        timer.current = window.setTimeout(() => apply(value, near), DEBOUNCE_MS);
      }}
      onSubmit={(value) => {
        apply(value, near);
        // Referme le clavier du téléphone, qui couvre les résultats
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      }}
    />
  );
  const options = (
    <>
      {nearest?.available ? (
        <button
          type="button"
          aria-pressed={near}
          disabled={offline}
          onClick={() => apply(text, !near)}
          className={cn(chipClass(near), "self-start disabled:border-border disabled:text-muted-foreground")}
        >
          <LocateFixed aria-hidden="true" className="size-4" />
          Les plus proches de moi
        </button>
      ) : null}
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Hors ligne : la recherche reprendra au retour du réseau.
        </p>
      ) : null}
    </>
  );
  const results = (
    <div aria-busy={pending} className={cn("flex flex-col gap-6 transition-opacity", pending && "opacity-60")}>
      {children}
    </div>
  );

  if (head)
    return (
      <>
        <Fronton title={head.title} meta={head.meta} tabs={head.tabs}>
          <div role="search">{field}</div>
        </Fronton>
        <PageBody className="gap-5">
          {options}
          {results}
        </PageBody>
      </>
    );
  return (
    <div className="flex flex-col gap-5">
      <div role="search" className="flex flex-col gap-3">
        {field}
        {options}
      </div>
      {results}
    </div>
  );
}
