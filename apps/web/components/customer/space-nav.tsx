"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ClipboardList, House, LayoutGrid, type LucideIcon } from "lucide-react";

import { cn } from "@/lib/utils";

// Navigation de l'espace restaurateur : barre fixe en bas sur téléphone, dans l'en-tête à partir de md.
const ITEMS: { href: string; label: string; icon: LucideIcon }[] = [
  { href: "/accueil", label: "Accueil", icon: House },
  { href: "/demandes", label: "Demandes", icon: ClipboardList },
  { href: "/equipements", label: "Équipements", icon: LayoutGrid },
];

export function SpaceNav({ placement }: { placement: "bottom" | "top" }) {
  const pathname = usePathname();
  const isCurrent = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`);

  if (placement === "top") {
    return (
      <nav aria-label="Espace restaurateur" className="hidden md:block">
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
                <item.icon aria-hidden="true" className="size-4" />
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
      aria-label="Espace restaurateur"
      className="fixed inset-x-0 bottom-0 z-10 border-t border-border bg-background md:hidden"
    >
      <ul className="grid grid-cols-3">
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
                  className="size-5"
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
