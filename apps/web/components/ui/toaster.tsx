"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Notifications éphémères (ADR 0013, section 8). Composant maison, sans dépendance.
// 2026-12-18 (demande du propriétaire) : une simple confirmation (succès ou information, sans bouton) n'ouvre plus de
// fenêtre en bas de l'écran, qui s'empilaient et masquaient la page lors d'actions successives. Le bouton qui a lancé
// l'action porte un instant une coche verte (attribut data-action-confirmed, styles dans globals.css) ; le texte
// reste annoncé aux lecteurs d'écran. Les erreurs et les messages avec un bouton (Rétablir, Réessayer…) restent affichés.
// - Deux zones annoncées : « polite » pour les confirmations, « assertive » pour les erreurs.
// - 5 s ; 10 s au moins avec une action ; minuteur en pause au survol et au focus ; Échap ferme.
// - Une erreur qui demande une action (sticky) ne disparaît pas seule.

export type ToastTone = "success" | "info" | "error";

export type ToastInput = {
  title: string;
  description?: string;
  tone?: ToastTone;
  action?: { label: string; onAction: () => void };
  /** Reste affiché jusqu'à ce que la personne le ferme. */
  sticky?: boolean;
};

type ToastItem = ToastInput & { id: number; tone: ToastTone; duration: number | null };

const MAX_VISIBLE = 3;
let items: ToastItem[] = [];
/** Dernière confirmation, lue par les lecteurs d'écran seulement. */
let announcement: { id: number; title: string } | null = null;

/** Éléments qui lancent une action : celui pressé en dernier reçoit la confirmation visuelle. */
const ACTION_SELECTOR = 'button, a[href], [role="button"], [role="switch"], [role="menuitem"], input[type="submit"]';
const CONFIRM_MS = 1_600;
/** Au-delà, l'élément pressé n'est plus considéré comme l'origine de l'action (envoi de fichier : 60 s au plus). */
const TARGET_MAX_AGE_MS = 90_000;
let lastTarget: { element: Element; at: number } | null = null;

function remember(element: Element | null) {
  if (element) lastTarget = { element, at: Date.now() };
}

if (typeof document !== "undefined") {
  document.addEventListener(
    "pointerdown",
    (event) => remember(event.target instanceof Element ? event.target.closest(ACTION_SELECTOR) : null),
    true,
  );
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      const active = event.target instanceof Element ? event.target : null;
      if (!active) return;
      const action = active.closest(ACTION_SELECTOR);
      // Entrée dans un champ : le formulaire est envoyé par son bouton principal
      remember(action ?? (event.key === "Enter" ? (active.closest("form")?.querySelector('[type="submit"]') ?? null) : null));
    },
    true,
  );
}

/** Confirmation visuelle sur l'élément qui a lancé l'action, s'il est encore affiché. */
function confirmOnTarget() {
  const target = lastTarget;
  if (!target || Date.now() - target.at > TARGET_MAX_AGE_MS || !target.element.isConnected) return;
  const element = target.element;
  element.removeAttribute("data-action-confirmed");
  // Relance l'animation si la même action est confirmée deux fois de suite
  void (element as HTMLElement).offsetWidth;
  // Pastille placée par rapport à l'élément : position relative seulement s'il n'est pas déjà positionné
  element.setAttribute("data-action-confirmed", getComputedStyle(element).position === "static" ? "static" : "");
  window.setTimeout(() => element.removeAttribute("data-action-confirmed"), CONFIRM_MS);
}
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Affiche une notification ; renvoie son identifiant (pour la fermer). */
export function toast(input: ToastInput): number {
  const id = nextId++;
  if ((input.tone ?? "success") !== "error" && !input.action && !input.sticky) {
    confirmOnTarget();
    announcement = { id, title: input.description ? `${input.title}. ${input.description}` : input.title };
    emit();
    return id;
  }
  const duration = input.sticky ? null : input.action ? 10_000 : 5_000;
  items = [...items, { ...input, id, tone: input.tone ?? "success", duration }].slice(-MAX_VISIBLE);
  emit();
  return id;
}

export function dismissToast(id: number) {
  items = items.filter((item) => item.id !== id);
  emit();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const EMPTY: ToastItem[] = [];
const getAnnouncement = () => announcement;
const NO_ANNOUNCEMENT = () => null;

export function Toaster() {
  const current = useSyncExternalStore(subscribe, () => items, () => EMPTY);
  const said = useSyncExternalStore(subscribe, getAnnouncement, NO_ANNOUNCEMENT);
  const polite = current.filter((item) => item.tone !== "error");
  const assertive = current.filter((item) => item.tone === "error");
  return (
    // Au-dessus de la barre de navigation du téléphone ; en bas à droite sur ordinateur.
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:inset-x-auto md:right-6 lg:bottom-6 md:items-end md:px-0">
      <div role="status" aria-live="polite" className="flex w-full flex-col gap-2 md:w-96">
        {said ? (
          <p key={said.id} className="sr-only">
            {said.title}
          </p>
        ) : null}
        {polite.map((item) => (
          <ToastView key={item.id} item={item} />
        ))}
      </div>
      <div role="alert" aria-live="assertive" className="flex w-full flex-col gap-2 md:w-96">
        {assertive.map((item) => (
          <ToastView key={item.id} item={item} />
        ))}
      </div>
    </div>
  );
}

const ICONS = { success: CircleCheck, info: Info, error: CircleAlert } as const;

function ToastView({ item }: { item: ToastItem }) {
  const [paused, setPaused] = useState(false);
  const remaining = useRef(item.duration);
  const Icon = ICONS[item.tone];

  useEffect(() => {
    if (remaining.current === null || paused) return;
    const started = Date.now();
    const timer = setTimeout(() => dismissToast(item.id), remaining.current);
    return () => {
      clearTimeout(timer);
      if (remaining.current !== null) remaining.current -= Date.now() - started;
    };
  }, [paused, item.id]);

  return (
    <div
      className="pointer-events-auto flex items-start gap-3 rounded-xl border-[1.5px] border-foreground bg-popover p-4 text-popover-foreground shadow-float"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
      onKeyDown={(event) => {
        if (event.key === "Escape") dismissToast(item.id);
      }}
    >
      <Icon
        aria-hidden="true"
        className={cn("mt-0.5 size-5 shrink-0", item.tone === "error" ? "text-destructive" : item.tone === "info" ? "text-info" : "text-success")}
      />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{item.title}</p>
        {item.description ? <p className="text-sm text-muted-foreground">{item.description}</p> : null}
        {item.action ? (
          <Button
            variant="outline"
            className="mt-2"
            onPress={() => {
              dismissToast(item.id);
              item.action?.onAction();
            }}
          >
            {item.action.label}
          </Button>
        ) : null}
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="-mt-2 -mr-2"
        aria-label="Fermer la notification"
        onPress={() => dismissToast(item.id)}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
