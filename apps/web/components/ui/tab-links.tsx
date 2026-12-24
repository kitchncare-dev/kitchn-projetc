"use client";

import { cn } from "cn";
import Link from "next/link";
import { useEffect, useRef } from "react";

// Onglets (demande du propriétaire, 2026-12-24) : les vues d'une même liste ou d'un même objet (« En cours »,
// « Historique »…), à la place des boutons de filtre. Un seul bloc gris aux angles des boutons, l'onglet ouvert en
// clair. Sur téléphone, la rangée défile et l'onglet ouvert reste visible. Un filtre qui s'ajoute à une vue reste
// une puce (`FilterChips`).

export const tabListClass = "flex w-full gap-1 overflow-x-auto rounded-xl bg-muted p-1 [scrollbar-width:none] sm:w-fit sm:max-w-full";

/** Apparence d'un onglet, partagée avec les sélecteurs qui ne changent pas d'adresse (finances, thème). */
export const tabClass = (current: boolean) =>
  cn(
    "flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-2.5 text-sm font-medium whitespace-nowrap transition-[background-color,color,box-shadow] duration-200 sm:px-5",
    "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
    current ? "bg-card text-foreground ring-1 ring-border dark:bg-input/40" : "text-muted-foreground hover:text-foreground",
  );

export type TabLink = { key: string; label: string; href: string; current: boolean; count?: number };

export function TabLinks({
  label,
  items,
  keepScroll = false,
}: {
  label: string;
  items: TabLink[];
  /** Sections d'un même objet : on reste où l'on est, sans ajouter d'étape au bouton Retour. */
  keepScroll?: boolean;
}) {
  const listRef = useRef<HTMLUListElement>(null);
  const currentKey = items.find((item) => item.current)?.key;
  useEffect(() => {
    const list = listRef.current;
    const tab = list?.querySelector<HTMLElement>("[aria-current=page]");
    if (!list || !tab) return;
    const [outer, inner] = [list.getBoundingClientRect(), tab.getBoundingClientRect()];
    if (inner.left < outer.left || inner.right > outer.right)
      list.scrollLeft += inner.left - outer.left - (outer.width - inner.width) / 2;
  }, [currentKey]);

  return (
    <nav aria-label={label} className="min-w-0">
      <ul ref={listRef} className={tabListClass}>
        {items.map((item) => (
          <li key={item.key} className="flex-auto shrink-0">
            <Link
              href={item.href}
              replace={keepScroll}
              scroll={!keepScroll}
              aria-current={item.current ? "page" : undefined}
              className={tabClass(item.current)}
            >
              {item.label}
              {item.count !== undefined ? <span className="font-normal tabular-nums">{item.count}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
