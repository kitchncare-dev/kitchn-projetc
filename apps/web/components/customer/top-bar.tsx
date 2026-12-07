import type { UnreadCount } from "@/lib/customer/notifications";

import { NotificationBell } from "./notification-bell";
import { ProfileMenu } from "./profile-menu";
import { SpaceNav } from "./space-nav";

/** En-tête de l'espace restaurateur : profil à gauche, cloche des notifications à droite. */
export function TopBar({
  firstName,
  lastName,
  email,
  organization,
  ownerId,
  unreadCount,
}: {
  firstName: string;
  lastName: string;
  email: string;
  organization: string;
  ownerId: string;
  unreadCount: UnreadCount | null;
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
          <ProfileMenu
            firstName={firstName}
            lastName={lastName}
            email={email}
            organization={organization}
          />
        </div>
        <SpaceNav placement="top" />
        <NotificationBell ownerId={ownerId} initial={unreadCount} />
      </div>
    </header>
  );
}
