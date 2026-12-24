"use client";

import Link from "next/link";
import { useEffect, useId, useRef, useState } from "react";
import { ArrowLeftRight, Building2, ChevronDown, LogOut, ShieldCheck, Store, UserRound } from "lucide-react";

import { EstablishmentSwitch, type EstablishmentOption } from "@/components/space/establishment-switch";
import { LogoutForm } from "@/components/site/logout-form";
import { Avatar } from "@/components/ui/avatar";
import { ColorSchemeSwitch } from "@/components/ui/color-scheme-switch";
import { cn } from "@/lib/utils";

/** Bouton du profil (établissement ou entreprise, nom) et son menu : identité, thème (clair, sombre, automatique), « Mon compte », « Changer d'espace », « Se déconnecter ». */
export function ProfileMenu({
  firstName,
  lastName,
  email,
  organization,
  accountHref = "/compte",
  canSwitchSpace = false,
  organizationLinks = false,
  adminLink = false,
  establishments = [],
  currentEstablishmentId = null,
  placement = "end",
}: {
  firstName: string;
  lastName: string;
  email: string;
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
  /** Où s'ouvre le menu : sous le bouton, à droite (`end`) ou à gauche (`start`) ; au-dessus, en bas d'une colonne (`above`). */
  placement?: "end" | "start" | "above";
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
        className="flex min-h-11 w-full min-w-0 cursor-pointer items-center gap-2 rounded-md px-1.5 text-left hover:bg-secondary md:px-2"
      >
        <Avatar firstName={firstName} lastName={lastName} size="sm" className="hidden md:inline-flex" />
        <span aria-hidden="true" className="min-w-0">
          <span className="block truncate leading-tight font-semibold">{establishment?.name ?? organization}</span>
          <span className="block truncate text-sm leading-tight text-muted-foreground">
            {firstName} {lastName}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
      </button>
      {open ? (
        <div
          id={panelId}
          className={cn(
            "float-panel absolute left-0 z-20 max-h-[calc(100dvh-10rem)] w-80 max-w-[calc(100vw-2rem)] overflow-y-auto",
            placement === "above" ? "bottom-full mb-2" : "top-full mt-2",
            placement === "end" && "md:right-0 md:left-auto",
          )}
        >
          <div className="px-4 py-3">
            <p className="font-semibold">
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
          <div className="border-t border-border px-4 py-3">
            <ColorSchemeSwitch />
          </div>
          <ul className="border-t border-border py-1">
            <li>
              <Link
                href={accountHref}
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center gap-3 px-4 hover:bg-accent focus-visible:-outline-offset-3"
              >
                <UserRound aria-hidden="true" className="size-5 text-muted-foreground" />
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
                      className="flex min-h-11 items-center gap-3 px-4 hover:bg-accent focus-visible:-outline-offset-3"
                    >
                      <Icon aria-hidden="true" className="size-5 text-muted-foreground" />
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
                  className="flex min-h-11 items-center gap-3 px-4 hover:bg-accent focus-visible:-outline-offset-3"
                >
                  <ShieldCheck aria-hidden="true" className="size-5 text-muted-foreground" />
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
                  className="flex min-h-11 items-center gap-3 px-4 hover:bg-accent focus-visible:-outline-offset-3"
                >
                  <ArrowLeftRight aria-hidden="true" className="size-5 text-muted-foreground" />
                  Changer d&apos;espace
                </Link>
              </li>
            ) : null}
            <li>
              <LogoutForm>
                <button
                  type="submit"
                  className="flex min-h-11 w-full items-center cursor-pointer gap-3 px-4 text-left hover:bg-accent focus-visible:-outline-offset-3"
                >
                  <LogOut aria-hidden="true" className="size-5 text-muted-foreground" />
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
