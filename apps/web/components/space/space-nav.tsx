"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ClipboardList,
  House,
  Inbox,
  LayoutGrid,
  PackageSearch,
  UserRound,
  Wallet,
  Wrench,
  type LucideIcon,
} from "lucide-react";

import { cn } from "@/lib/utils";

// Navigation d'un espace connecté : barre fixe en bas sur téléphone, dans la barre émaillée du haut à partir de md. La
// rubrique courante porte un trait d'encre ; le jaune reste réservé à l'action.
// Les rubriques sont définies ici (composant client : une icône ne se transmet pas depuis le serveur).
type Item = { href: string; label: string; icon: LucideIcon };

const SPACES: Record<"customer" | "technician", { label: string; items: Item[] }> = {
  customer: {
    label: "Espace restaurateur",
    items: [
      { href: "/accueil", label: "Accueil", icon: House },
      { href: "/demandes", label: "Demandes", icon: ClipboardList },
      { href: "/equipements", label: "Équipements", icon: LayoutGrid },
      { href: "/finances", label: "Finances", icon: Wallet },
    ],
  },
  technician: {
    label: "Espace technicien",
    items: [
      { href: "/technicien", label: "Accueil", icon: House },
      { href: "/technicien/propositions", label: "Propositions", icon: Inbox },
      { href: "/technicien/affectations", label: "Missions", icon: Wrench },
      { href: "/technicien/pieces", label: "Pièces", icon: PackageSearch },
      { href: "/technicien/profil", label: "Profil", icon: UserRound },
    ],
  },
};

/** Pages rattachées à une rubrique sans être sous son adresse (le dossier fait partie du profil). */
const ALSO: Record<string, string[]> = {
  "/accueil": ["/planning", "/pieces"],
  "/technicien/profil": [
    "/technicien/dossier",
    "/technicien/competences",
    "/technicien/zone",
    "/technicien/disponibilites",
    "/technicien/finances",
    "/technicien/avis",
    "/technicien/equipe",
    "/technicien/compte",
  ],
};

export function SpaceNav({
  space = "customer",
  placement,
}: {
  space?: "customer" | "technician";
  placement: "bottom" | "top";
}) {
  const { label, items: ITEMS } = SPACES[space];
  const pathname = usePathname();
  const isCurrent = (href: string) =>
    // L'accueil technicien est le parent de toutes les rubriques : il n'est courant que sur sa propre adresse.
    href === "/technicien"
      ? pathname === href
      : [href, ...(ALSO[href] ?? [])].some(
          (base) => pathname === base || pathname.startsWith(`${base}/`),
        );

  if (placement === "top") {
    return (
      <nav aria-label={label} className="hidden self-stretch lg:block">
        <ul className="flex h-full items-stretch gap-1">
          {ITEMS.map((item) => (
            <li key={item.href} className="flex">
              <Link
                href={item.href}
                aria-current={isCurrent(item.href) ? "page" : undefined}
                className={cn(
                  "relative inline-flex min-h-11 items-center px-3 text-sm font-semibold transition-colors duration-100 focus-visible:-outline-offset-3 xl:px-4",
                  isCurrent(item.href)
                    ? "text-foreground after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:bg-foreground xl:after:inset-x-4"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    );
  }

  return (
    <nav
      aria-label={label}
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background pb-[env(safe-area-inset-bottom)] lg:hidden"
    >
      <ul
        className={cn(
          "mx-auto grid max-w-2xl",
          ITEMS.length === 5 ? "grid-cols-5" : ITEMS.length === 4 ? "grid-cols-4" : "grid-cols-3",
        )}
      >
        {ITEMS.map((item) => {
          const current = isCurrent(item.href);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? "page" : undefined}
                className={cn(
                  "relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium text-muted-foreground focus-visible:-outline-offset-3",
                  current && "font-semibold text-foreground before:absolute before:inset-x-0 before:-top-px before:h-[3px] before:bg-foreground",
                )}
              >
                <item.icon
                  aria-hidden="true"
                  className={cn("size-6", current && "[stroke-width:2.25]")}
                />
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
