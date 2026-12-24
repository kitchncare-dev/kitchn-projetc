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

// Navigation d'un espace connecté : barre fixe en bas sur téléphone, dans l'en-tête à partir de md.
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
      <nav aria-label={label} className="hidden md:block">
        <ul className="flex items-center gap-1">
          {ITEMS.map((item) => (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={isCurrent(item.href) ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-md px-3 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isCurrent(item.href) && "text-foreground",
                )}
              >
                <item.icon aria-hidden="true" className={cn("size-4", isCurrent(item.href) && "dark:text-brand")} />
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
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background md:hidden"
    >
      <ul
        className={cn(
          "grid",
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
                  "flex min-h-16 flex-col items-center justify-center gap-1 text-xs text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none focus-visible:ring-inset",
                  current && "font-medium text-foreground",
                )}
              >
                <item.icon
                  aria-hidden="true"
                  className={cn("size-5", current && "dark:text-brand")}
                  strokeWidth={current ? 2.25 : 1.75}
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
