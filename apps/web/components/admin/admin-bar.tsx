import Link from "next/link";

import { ProfileMenu } from "@/components/space/profile-menu";

/** En-tête de l'administration : profil (« Mon compte » mène au second facteur) et retour à son espace. */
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
    <header className="border-b border-border">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30 focus:bg-background focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>
      <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        <div className="min-w-0">
          <ProfileMenu firstName={firstName} lastName={lastName} email={email} organization="Administration" accountHref="/admin/securite" />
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
