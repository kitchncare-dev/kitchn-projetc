"use client";

import { useState, useSyncExternalStore, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button, Dialog, DialogTrigger, Heading, Modal, ModalOverlay } from "react-aria-components";

import { buttonVariants } from "@/components/ui/button-variants";
import { cn } from "@/lib/utils";

// Bouton en pilule qui ouvre un panneau : feuille du bas sur mobile, fenêtre centrée sur ordinateur
// (kitchn-design : ce qui flotte prend `shadow-md`). Sert à garder une page courte : diagnostic, devis, messages…
// `openOnHash` : s'ouvre seul quand l'adresse se termine par cette ancre (lien d'une notification, ex. `#conversation`).
// `disabled` : le bouton reste visible, grisé, tant que le contenu n'existe pas (ex. devis pas encore envoyé).

function subscribeHash(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export function Sheet({
  label,
  title,
  icon,
  hint,
  disabled = false,
  variant = "secondary",
  row,
  openOnHash,
  children,
}: {
  label: string;
  /** Titre du panneau ; par défaut, le libellé du bouton. */
  title?: string;
  icon?: ReactNode;
  /** Précision lue avec le bouton grisé (« pas encore envoyé »). */
  hint?: string;
  disabled?: boolean;
  variant?: "default" | "secondary" | "outline";
  /** Déclencheur en ligne de liste (icône, libellé, chevron) au lieu d'une pilule. */
  row?: ReactNode;
  openOnHash?: string;
  children: ReactNode;
}) {
  const hashOpen = useSyncExternalStore(
    subscribeHash,
    () => (openOnHash ? window.location.hash === `#${openOnHash}` : false),
    () => false,
  );
  // `null` tant que la personne n'a ni ouvert ni fermé : l'ancre de l'adresse décide.
  const [choice, setChoice] = useState<boolean | null>(null);

  function onOpenChange(open: boolean) {
    setChoice(open);
    // Fermé : l'ancre est retirée, pour ne pas rouvrir le panneau au retour sur la page.
    if (!open && hashOpen) window.history.replaceState(null, "", window.location.pathname + window.location.search);
  }

  return (
    <DialogTrigger isOpen={choice ?? hashOpen} onOpenChange={onOpenChange}>
      <Button
        isDisabled={disabled}
        aria-label={hint ? `${label}, ${hint}` : undefined}
        className={
          row
            ? "block w-full cursor-pointer text-left outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring sm:px-2"
            : cn(buttonVariants({ variant, size: "touch" }), "cursor-pointer data-[disabled]:cursor-not-allowed")
        }
      >
        {row ?? (
          <>
            {icon}
            {label}
          </>
        )}
      </Button>
      <ModalOverlay
        isDismissable
        className="fixed inset-0 z-50 flex items-end justify-center bg-foreground/40 data-[entering]:animate-in data-[entering]:fade-in data-[exiting]:animate-out data-[exiting]:fade-out sm:items-center sm:p-6"
      >
        <Modal className="w-full max-w-lg data-[entering]:animate-in data-[entering]:slide-in-from-bottom-4 data-[entering]:duration-200">
          <Dialog className="flex max-h-[85dvh] flex-col overflow-hidden rounded-t-xl bg-background shadow-md outline-none sm:rounded-xl">
            {({ close }) => (
              <>
                <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-3 sm:px-6">
                  <Heading slot="title" className="font-heading text-xl font-semibold">
                    {title ?? label}
                  </Heading>
                  <Button
                    onPress={close}
                    aria-label="Fermer"
                    className="flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
                  >
                    <X aria-hidden="true" className="size-5" />
                  </Button>
                </div>
                <div className="flex flex-col gap-4 overflow-y-auto px-4 py-5 pb-8 sm:px-6">{children}</div>
              </>
            )}
          </Dialog>
        </Modal>
      </ModalOverlay>
    </DialogTrigger>
  );
}
