import type { ReactNode } from "react";

import { NotificationBell } from "@/components/notifications/notification-bell";
import type { UnreadCount } from "@/lib/customer/notifications";

import type { EstablishmentOption } from "./establishment-switch";
import { ProfileMenu } from "./profile-menu";

/**
 * En-tête d'un espace connecté : profil à gauche, navigation (à partir de md), actions propres à l'espace
 * (interrupteur « En ligne » du technicien…) et cloche des notifications à droite.
 */
export function TopBar({
  firstName,
  lastName,
  email,
  hasPhoto,
  organization,
  ownerId,
  unreadCount,
  nav,
  actions,
  accountHref,
  notificationsHref,
  canSwitchSpace = false,
  organizationLinks = false,
  adminLink = false,
  establishments,
  currentEstablishmentId,
}: {
  firstName: string;
  lastName: string;
  email: string;
  hasPhoto?: boolean;
  organization: string;
  ownerId: string;
  unreadCount: UnreadCount | null;
  /** Navigation de l'espace, placée dans l'en-tête à partir de md. */
  nav: ReactNode;
  actions?: ReactNode;
  accountHref?: string;
  notificationsHref?: string;
  /** Plusieurs organisations : « Changer d'espace » dans le menu du profil. */
  canSwitchSpace?: boolean;
  /** Espace restaurateur : « Établissements » et « Organisation » dans le menu du profil. */
  organizationLinks?: boolean;
  /** Équipe de la plateforme : « Administration » dans le menu du profil. */
  adminLink?: boolean;
  /** Restaurateur : établissements et établissement courant (menu du profil). */
  establishments?: EstablishmentOption[];
  currentEstablishmentId?: string | null;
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
            hasPhoto={hasPhoto}
            organization={organization}
            accountHref={accountHref}
            canSwitchSpace={canSwitchSpace}
            organizationLinks={organizationLinks}
            adminLink={adminLink}
            establishments={establishments}
            currentEstablishmentId={currentEstablishmentId}
          />
        </div>
        {nav}
        <div className="flex shrink-0 items-center gap-2">
          {actions}
          <NotificationBell ownerId={ownerId} initial={unreadCount} href={notificationsHref} />
        </div>
      </div>
    </header>
  );
}
