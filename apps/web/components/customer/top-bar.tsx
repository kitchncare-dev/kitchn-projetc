import Link from "next/link";
import { Bell } from "lucide-react";

import { ProfileMenu } from "./profile-menu";
import { SpaceNav } from "./space-nav";

/** En-tête de l'espace restaurateur : profil à gauche, cloche des notifications à droite. */
export function TopBar({
  firstName,
  lastName,
  email,
  organization,
  unreadCount,
}: {
  firstName: string;
  lastName: string;
  email: string;
  organization: string;
  unreadCount: number | null;
}) {
  const bellLabel =
    unreadCount && unreadCount > 0
      ? `Notifications, ${unreadCount} non lue${unreadCount > 1 ? "s" : ""}`
      : "Notifications";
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
        <Link
          href="/notifications"
          aria-label={bellLabel}
          className="relative flex size-11 shrink-0 items-center justify-center rounded-md hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
        >
          <Bell aria-hidden="true" className="size-5" />
          {unreadCount && unreadCount > 0 ? (
            <span
              aria-hidden="true"
              className="absolute top-1.5 right-1.5 flex min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs font-medium text-primary-foreground"
            >
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : null}
        </Link>
      </div>
    </header>
  );
}
