"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeftRight, Building2, LogOut, ShieldCheck, Store, UserRound } from "lucide-react";

import { EstablishmentSwitch, type EstablishmentOption } from "@/components/space/establishment-switch";
import { MyAvatar } from "@/components/space/my-avatar";
import { LogoutForm } from "@/components/site/logout-form";
import { ColorSchemeSwitch } from "@/components/ui/color-scheme-switch";
import { cn } from "@/lib/utils";

/** Bouton du profil (initiales) et son menu : identité, thème (clair, sombre, automatique), « Mon compte », « Changer d'espace », « Se déconnecter ». */
export function ProfileMenu({
  firstName,
  lastName,
  email,
  hasPhoto = false,
  organization,
  accountHref = "/compte",
  canSwitchSpace = false,
  organizationLinks = false,
  adminLink = false,
  establishments = [],
  currentEstablishmentId = null,
  placement = "below",
}: {
  firstName: string;
  lastName: string;
  email: string;
  /** Photo de profil déposée (technicien) ; sinon, les initiales. */
  hasPhoto?: boolean;
  organization: string;
  /** Page « Mon compte » de l'espace. */
  accountHref?: string;
  /** Plusieurs organisations : lien vers /choisir-un-espace. */
  canSwitchSpace?: boolean;
  /** Espace restaurateur : liens vers les établissements (R20) et l'organisation (R30). */
  organizationLinks?: boolean;
  /** Équipe de la plateforme : lien vers l'administration. */
  adminLink?: boolean;
  /** Restaurateur : ses établissements ; à partir de deux, le menu permet d'en changer. */
  establishments?: EstablishmentOption[];
  currentEstablishmentId?: string | null;
  /** Le menu s'ouvre sous le bouton, ou au-dessus quand il est en bas d'une colonne. */
  placement?: "below" | "above";
}) {
  const [open, setOpen] = useState(false);
  const several = establishments.length > 1;
  const establishment = several ? establishments.find((item) => item.id === currentEstablishmentId) : undefined;
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  // Fermeture au clic en dehors et à la touche Échap (le focus revient au bouton).
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        aria-label={`Profil de ${firstName} ${lastName}`}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-11 items-center gap-3 rounded-md pr-2 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <MyAvatar firstName={firstName} lastName={lastName} hasPhoto={hasPhoto} />
        <span aria-hidden="true" className="min-w-0">
          <span className="block truncate font-medium">{establishment?.name ?? organization}</span>
          <span className="block truncate text-sm text-muted-foreground">
            {firstName} {lastName}
          </span>
        </span>
      </button>
      {open ? (
        <div
          id={panelId}
          className={cn(
            placement === "above" ? "bottom-full mb-2" : "top-full mt-2",
            "absolute left-0 z-20 w-80 max-h-[calc(100dvh-10rem)] max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-border bg-popover p-2 text-popover-foreground shadow-md",
          )}
        >
          <div className="px-3 py-2">
            <p className="font-medium">
              {firstName} {lastName}
            </p>
            <p className="truncate text-sm text-muted-foreground">{email}</p>
          </div>
          {several ? (
            <EstablishmentSwitch
              establishments={establishments}
              currentId={currentEstablishmentId}
              onDone={() => {
                setOpen(false);
                buttonRef.current?.focus();
              }}
            />
          ) : null}
          <div className="border-t border-border px-1 py-2">
            <ColorSchemeSwitch />
          </div>
          <ul className="mt-1 border-t border-border pt-1">
            <li>
              <Link
                href={accountHref}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <UserRound aria-hidden="true" className="size-4" />
                Mon compte
              </Link>
            </li>
            {organizationLinks
              ? (
                  [
                    { href: "/etablissements", label: "Établissements", Icon: Store },
                    { href: "/organisation", label: "Organisation", Icon: Building2 },
                  ] as const
                ).map(({ href, label, Icon }) => (
                  <li key={href}>
                    <Link
                      href={href}
                      onClick={() => setOpen(false)}
                      className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                    >
                      <Icon aria-hidden="true" className="size-4" />
                      {label}
                    </Link>
                  </li>
                ))
              : null}
            {adminLink ? (
              <li>
                <Link
                  href="/admin"
                  prefetch={false}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <ShieldCheck aria-hidden="true" className="size-4" />
                  Administration
                </Link>
              </li>
            ) : null}
            {canSwitchSpace ? (
              <li>
                <Link
                  href="/choisir-un-espace"
                  prefetch={false}
                  onClick={() => setOpen(false)}
                  className="flex min-h-11 items-center gap-3 rounded-md px-3 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <ArrowLeftRight aria-hidden="true" className="size-4" />
                  Changer d&apos;espace
                </Link>
              </li>
            ) : null}
            <li>
              <LogoutForm>
                <button
                  type="submit"
                  className="flex min-h-11 w-full items-center gap-3 rounded-md px-3 text-left hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                >
                  <LogOut aria-hidden="true" className="size-4" />
                  Se déconnecter
                </button>
              </LogoutForm>
            </li>
          </ul>
        </div>
      ) : null}
    </div>
  );
}
