import { cn } from "cn";
import Link from "next/link";

// Onglets posés au bas du fronton : les vues d'une même liste ou d'un même objet. L'onglet courant a la couleur du
// corps de la page et s'y raccorde, comme l'intercalaire d'un classeur.

/** Apparence d'un onglet, partagée avec les onglets qui ne changent pas d'adresse (finances). */
export const tabClass = (current: boolean) =>
  cn(
    "flex min-h-11 cursor-pointer items-center gap-2 rounded-t-md px-4 text-sm font-semibold whitespace-nowrap transition-colors duration-100 focus-visible:-outline-offset-3",
    current ? "tab-current" : "text-muted-foreground hover:text-foreground",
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
  return (
    <nav aria-label={label} className="-mx-4 sm:mx-0">
      <ul className="flex overflow-x-auto px-4 [scrollbar-width:none] sm:px-0">
        {items.map((item) => (
          <li key={item.key} className="shrink-0">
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
