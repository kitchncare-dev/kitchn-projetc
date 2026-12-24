import Link from "next/link";

import { ProfileMenu } from "@/components/space/profile-menu";

/**
 * En-tête de l'administration : profil (« Mon compte », thème, déconnexion) et retour à son espace. Sur ordinateur, le
 * panneau latéral le remplace, sauf avant la validation du second facteur.
 */
export function AdminBar({
  firstName,
  lastName,
  email,
  hasPhoto,
  hasSpace,
}: {
  firstName: string;
  lastName: string;
  email: string;
  hasPhoto: boolean;
  /** La personne appartient aussi à une organisation : lien vers son espace. */
  hasSpace: boolean;
}) {
  return (
    <header className="border-b border-border lg:group-has-[[data-admin-rail]]/admin:hidden print:hidden">
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <ProfileMenu firstName={firstName} lastName={lastName} email={email} hasPhoto={hasPhoto} organization="Administration" accountHref="/admin/compte" />
        </div>
        {hasSpace ? (
          <Link
            href="/"
            prefetch={false}
            className="flex min-h-11 shrink-0 items-center rounded-md px-3 font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            Mon espace
          </Link>
        ) : null}
      </div>
    </header>
  );
}
