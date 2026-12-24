import Link from "next/link";

import { Mark } from "@/components/site/wordmark";
import { ProfileMenu } from "@/components/space/profile-menu";
import { pageWidth } from "@/components/ui/fronton";
import { cn } from "@/lib/utils";

/**
 * Barre du haut de l'administration : profil (« Mon compte », thème, déconnexion) et retour à son espace. Sur ordinateur,
 * elle laisse la place à la colonne de rubriques (`AdminRail`), sauf avant la validation du second facteur.
 */
export function AdminBar({
  firstName,
  lastName,
  email,
  hasSpace,
}: {
  firstName: string;
  lastName: string;
  email: string;
  /** La personne appartient aussi à une organisation : lien vers son espace. */
  hasSpace: boolean;
}) {
  return (
    <header className="on-enamel border-b border-border lg:group-has-[[data-admin-rail]]/admin:hidden print:hidden">
      <div className={cn(pageWidth, "flex h-15 items-center justify-between gap-3 md:h-16")}>
        <div className="flex min-w-0 items-center gap-2">
          <Mark href="/admin" label="Menu de l'administration" className="-ml-1" />
          <ProfileMenu
            firstName={firstName}
            lastName={lastName}
            email={email}
            organization="Administration"
            accountHref="/admin/compte"
            placement="start"
          />
        </div>
        {hasSpace ? (
          <Link href="/" prefetch={false} className="flex min-h-11 shrink-0 items-center rounded-md px-3 text-sm font-semibold hover:bg-secondary">
            Mon espace
          </Link>
        ) : null}
      </div>
    </header>
  );
}
