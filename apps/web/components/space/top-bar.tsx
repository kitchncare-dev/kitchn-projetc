import type { ReactNode } from "react";

import { NotificationBell } from "@/components/notifications/notification-bell";
import { Mark, Wordmark } from "@/components/site/wordmark";
import { pageWidth } from "@/components/ui/fronton";
import type { UnreadCount } from "@/lib/customer/notifications";
import { cn } from "@/lib/utils";

import type { EstablishmentOption } from "./establishment-switch";
import { ProfileMenu } from "./profile-menu";

/**
 * Barre du haut d'un espace connecté, émaillée : le fronton de la page la prolonge. Marque, navigation (à partir de md),
 * établissement ou entreprise (menu du profil), actions propres à l'espace (interrupteur « En ligne » du technicien…)
 * et cloche des notifications.
 */
export function TopBar({
  home,
  firstName,
  lastName,
  email,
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
  /** Accueil de l'espace (la marque y mène). */
  home: string;
  firstName: string;
  lastName: string;
  email: string;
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
    <header className="on-enamel border-b border-border">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-30 focus:bg-background focus:px-3 focus:py-2"
      >
        Aller au contenu
      </a>
      <div className={cn(pageWidth, "flex h-15 items-center gap-1 pr-2 pl-3 sm:pr-4 sm:pl-6 lg:h-16 lg:gap-3 lg:px-8")}>
        <Mark href={home} label="Kitchn, accueil" className="lg:hidden" />
        <Wordmark href={home} className="hidden lg:mr-4 lg:inline-flex xl:mr-8" />
        {nav}
        {/* Sur ordinateur, le profil passe à droite, après la cloche. */}
        <div className="min-w-0 flex-1 lg:order-last lg:max-w-60 lg:flex-none">
          <ProfileMenu
            firstName={firstName}
            lastName={lastName}
            email={email}
            organization={organization}
            accountHref={accountHref}
            canSwitchSpace={canSwitchSpace}
            organizationLinks={organizationLinks}
            adminLink={adminLink}
            establishments={establishments}
            currentEstablishmentId={currentEstablishmentId}
          />
        </div>
        <div className="flex shrink-0 items-center md:gap-2 lg:ml-auto">
          {actions}
          <NotificationBell ownerId={ownerId} initial={unreadCount} href={notificationsHref} />
        </div>
      </div>
    </header>
  );
}
