"use client";

import { type CSSProperties, useEffect, useRef } from "react";

import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { Lamp } from "@/components/ui/status";
import { cn } from "@/lib/utils";

// Exemple de demande sur la page d'accueil (P01) : la même tête émaillée et les mêmes voyants que dans l'application.
// Seul moment animé de la page : les voyants s'allument l'un après l'autre quand l'exemple devient visible
// (globals.css, « Exemple de demande »). Sans script ou sans mouvement, tout est allumé d'emblée.

const STEPS = [
  { time: "14 h 02", title: "Demande envoyée" },
  { time: "14 h 06", title: "Julien M. prend la demande" },
  { time: "14 h 41", title: "Arrivée sur place" },
  { time: "15 h 10", title: "Diagnostic reçu" },
  { time: "15 h 32", title: "Devis reçu", detail: "À vous : réparer, planifier ou refuser" },
];

/** Écart entre deux voyants (ms). */
const STEP = 550;

export function RequestExample({ className }: { className?: string }) {
  const ref = useRef<HTMLElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof IntersectionObserver === "undefined") return;
    // L'attribut est posé directement sur le nœud : lancer l'animation ne demande aucun nouveau rendu.
    node.dataset.steps = "wait";
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        node.dataset.steps = "play";
        observer.disconnect();
      },
      { threshold: 0.35 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <figure ref={ref} className={cn("flex flex-col gap-3", className)}>
      <div className="overflow-hidden rounded-xl border-[1.5px] border-foreground">
        <div className="on-enamel flex items-start justify-between gap-4 p-4 sm:p-5">
          <div>
            <p className="font-heading text-2xl font-bold">Four mixte</p>
            <p className="text-sm text-muted-foreground">Cuisine principale · ne chauffe plus</p>
          </div>
          <EquipmentDrawing name="Four mixte" className="size-12 text-muted-foreground" />
        </div>
        <ol className="p-4 sm:p-5">
          {STEPS.map((step, index) => {
            const last = index === STEPS.length - 1;
            return (
              <li key={step.title} className="relative flex gap-3 pb-5 last:pb-0" style={{ "--at": `${index * STEP}ms` } as CSSProperties}>
                {last ? null : <span aria-hidden="true" className="absolute top-6 bottom-0.5 left-[0.55rem] w-[1.5px] bg-border" />}
                <span className="relative mt-0.5 size-4.5 shrink-0">
                  <Lamp tone="off" className="absolute inset-0 size-4.5" />
                  <Lamp tone={last ? "todo" : "done"} className="example-lamp absolute inset-0 size-4.5 bg-background" />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">{step.title}</span>
                  {step.detail ? <span className="text-sm text-muted-foreground">{step.detail}</span> : null}
                </span>
                <span className="shrink-0 text-sm leading-6 text-muted-foreground">{step.time}</span>
              </li>
            );
          })}
        </ol>
      </div>
      <figcaption className="text-sm text-muted-foreground">Exemple de demande, une heure et demie après l&apos;envoi.</figcaption>
    </figure>
  );
}
