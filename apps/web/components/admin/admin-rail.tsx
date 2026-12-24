"use client";

import { cn } from "cn";
import { ArrowLeftRight } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { ProfileMenu } from "@/components/space/profile-menu";
import { adminTrail, groupSections, type AdminSection, type Crumb } from "@/lib/admin/sections";

// Panneau latéral de l'administration (demande du propriétaire, 2026-12-24) : sur ordinateur, les rubriques permises,
// groupées et toujours visibles, le profil en bas. Sur téléphone, l'accueil est le menu et la barre du haut y ramène
// (`AdminNav`). `data-admin-rail` : la barre du profil (`AdminBar`) s'efface quand le panneau est là.

const HOME: Crumb = { label: "Accueil", href: "/admin" };
const ITEM =
  "flex min-h-10 items-center gap-3 rounded-lg px-3 outline-none transition-colors duration-150 focus-visible:ring-2 focus-visible:ring-sidebar-ring focus-visible:ring-inset";

function RailLink({ href, label, current }: Crumb & { current: boolean }) {
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={cn(
        ITEM,
        current
          ? "bg-muted font-medium text-foreground"
          : "text-muted-foreground hover:bg-muted hover:text-foreground",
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
  hasPhoto,
  hasSpace,
}: {
  sections: AdminSection[];
  firstName: string;
  lastName: string;
  email: string;
  hasPhoto: boolean;
  /** La personne appartient aussi à une organisation : lien vers son espace. */
  hasSpace: boolean;
}) {
  const pathname = usePathname();
  const section = adminTrail(pathname, sections)[0]?.href;
  return (
    <header
      data-admin-rail
      className="sticky top-0 z-20 hidden h-dvh w-64 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground lg:flex print:hidden"
    >
      <p className="px-5 pt-5 font-heading text-xl font-semibold">Kitchn</p>
      <nav aria-label="Rubriques de l'administration" className="flex flex-1 flex-col gap-5 overflow-y-auto px-2 py-4">
        <RailLink {...HOME} current={pathname === HOME.href} />
        {groupSections(sections).map(({ group, items }) => (
          <div key={group} className="flex flex-col gap-1">
            <p id={`rubriques-${group}`} className="px-3 text-sm font-medium">
              {group}
            </p>
            <ul aria-labelledby={`rubriques-${group}`} className="flex flex-col gap-0.5">
              {items.map(({ href, label }) => (
                <li key={href}>
                  <RailLink href={href} label={label} current={section === href} />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <div className="flex flex-col gap-1 border-t border-sidebar-border p-3">
        {hasSpace ? (
          <Link href="/" prefetch={false} className={cn(ITEM, "text-muted-foreground hover:bg-muted hover:text-foreground")}>
            <ArrowLeftRight aria-hidden="true" className="size-4" />
            Mon espace
          </Link>
        ) : null}
        <ProfileMenu
          firstName={firstName}
          lastName={lastName}
          email={email}
          hasPhoto={hasPhoto}
          organization="Administration"
          accountHref="/admin/compte"
          placement="above"
        />
      </div>
    </header>
  );
}
