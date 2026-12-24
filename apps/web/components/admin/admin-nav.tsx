"use client";

import { cn } from "cn";
import { ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { createContext, useContext, useState, type ReactNode } from "react";

import { Wordmark } from "@/components/site/wordmark";
import { ProfileMenu } from "@/components/space/profile-menu";
import { BackLink } from "@/components/ui/fronton";
import { adminTrail, groupSections, type AdminSection, type Crumb } from "@/lib/admin/sections";

// Navigation de l'administration. Ordinateur : colonne émaillée à gauche, rubriques groupées, toujours visible.
// Téléphone : l'accueil est le menu, et chaque page y revient par son lien de retour (`AdminBack`).

const HOME = "/admin";
type NavState = { sections: Crumb[]; searches: Record<string, string> };
const NavContext = createContext<NavState>({ sections: [], searches: {} });

/** Rubriques permises et dernière recherche de chaque page visitée (filtres, numéro de page), pour les retrouver au retour. */
export function AdminNavProvider({ sections, children }: { sections: Crumb[]; children: ReactNode }) {
  const pathname = usePathname();
  const query = useSearchParams().toString();
  const [searches, setSearches] = useState<Record<string, string>>({});
  if ((searches[pathname] ?? "") !== query) setSearches({ ...searches, [pathname]: query });
  return <NavContext value={{ sections, searches }}>{children}</NavContext>;
}

/**
 * Lien de retour du fronton. Il vise la page parente et non l'historique : il marche aussi quand la page est ouverte
 * par un lien direct. Sur ordinateur, une rubrique n'en a pas besoin : la colonne est là. `top` : page ouverte par un
 * onglet de sa rubrique, elle revient au même endroit que la rubrique elle-même.
 */
export function AdminBack({ top = false }: { top?: boolean }) {
  const pathname = usePathname();
  const { sections, searches } = useContext(NavContext);
  const parent = top ? undefined : adminTrail(pathname, sections).at(-2);
  if (parent) {
    const query = searches[parent.href];
    return <BackLink href={query ? `${parent.href}?${query}` : parent.href}>{parent.label}</BackLink>;
  }
  return (
    <>
      <span className="lg:hidden">
        <BackLink href={HOME}>Menu</BackLink>
      </span>
      <span aria-hidden="true" className="hidden h-6 lg:block" />
    </>
  );
}

function RailLink({ href, label, current }: Crumb & { current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        "relative flex min-h-9 items-center rounded-md px-3 transition-colors duration-100 before:absolute before:inset-y-1.5 before:-left-2 before:w-0.75",
        current ? "bg-secondary font-semibold before:bg-foreground" : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      {label}
    </Link>
  );
}

export function AdminRail({
  sections,
  firstName,
  lastName,
  email,
  hasSpace,
}: {
  sections: AdminSection[];
  firstName: string;
  lastName: string;
  email: string;
  /** La personne appartient aussi à une organisation : lien vers son espace. */
  hasSpace: boolean;
}) {
  const pathname = usePathname();
  const isCurrent = (href: string) => (href === HOME ? pathname === HOME : adminTrail(pathname, sections)[0]?.href === href);
  return (
    <header
      data-admin-rail
      className="on-enamel sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-border lg:flex print:hidden"
    >
      <div className="px-5 pt-3">
        <Wordmark href={HOME} />
      </div>
      <nav aria-label="Rubriques de l'administration" className="flex flex-1 flex-col gap-5 overflow-y-auto px-2 py-4">
        <RailLink href={HOME} label="Accueil" current={isCurrent(HOME)} />
        {groupSections(sections).map(({ group, items }) => (
          <div key={group} className="flex flex-col gap-0.5">
            <p id={`rubriques-${group}`} className="px-3 pb-1 font-heading font-bold">
              {group}
            </p>
            <ul aria-labelledby={`rubriques-${group}`} className="flex flex-col gap-0.5">
              {items.map(({ href, label }) => (
                <li key={href}>
                  <RailLink href={href} label={label} current={isCurrent(href)} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="flex flex-col gap-1 border-t border-border p-2">
        {hasSpace ? (
          <Link
            href="/"
            prefetch={false}
            className="flex min-h-11 items-center gap-3 rounded-md px-3 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <ArrowLeftRight aria-hidden="true" className="size-5" />
            Mon espace
          </Link>
        ) : null}
        <ProfileMenu
          firstName={firstName}
          lastName={lastName}
          email={email}
          organization="Administration"
          accountHref="/admin/compte"
          placement="above"
        />
      </div>
    </header>
  );
}
