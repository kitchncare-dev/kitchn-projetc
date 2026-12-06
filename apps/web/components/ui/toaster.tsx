"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { CircleAlert, CircleCheck, Info, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Notifications éphémères (ADR 0013, section 8). Composant maison, sans dépendance.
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
let nextId = 1;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

/** Affiche une notification ; renvoie son identifiant (pour la fermer). */
export function toast(input: ToastInput): number {
  const id = nextId++;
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

export function Toaster() {
  const current = useSyncExternalStore(subscribe, () => items, () => EMPTY);
  const polite = current.filter((item) => item.tone !== "error");
  const assertive = current.filter((item) => item.tone === "error");
  return (
    // Au-dessus de la barre de navigation du téléphone ; en bas à droite sur ordinateur.
    <div className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:inset-x-auto md:right-6 md:bottom-6 md:items-end md:px-0">
      <div role="status" aria-live="polite" className="flex w-full flex-col gap-2 md:w-96">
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
      className="pointer-events-auto flex items-start gap-3 rounded-md border border-border bg-card p-4 text-card-foreground shadow-md"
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
        className={cn("mt-0.5 size-5 shrink-0", item.tone === "error" ? "text-destructive" : "text-primary")}
      />
      <div className="min-w-0 flex-1">
        <p className="font-medium">{item.title}</p>
        {item.description ? <p className="text-sm text-muted-foreground">{item.description}</p> : null}
        {item.action ? (
          <Button
            variant="outline"
            size="lg"
            className="mt-2 min-h-11"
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
        size="icon-lg"
        className="size-11 shrink-0"
        aria-label="Fermer la notification"
        onPress={() => dismissToast(item.id)}
      >
        <X aria-hidden="true" />
      </Button>
    </div>
  );
}
