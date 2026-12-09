"use client";

import { type CSSProperties, useEffect, useRef } from "react";
import { Clock } from "lucide-react";

import { Avatar } from "@/components/ui/avatar";

// Bon d'intervention de la page d'accueil (P01) : les étapes d'une demande s'allument l'une après l'autre
// quand le bon devient visible. Les styles et le minutage sont dans globals.css (« Bon d'intervention »).

// `technician` : technicien cité à cette étape, avec son avatar et « Prénom N. », comme dans l'application.
type TicketStep = { title: string; technician?: { firstName: string; lastName: string } };

const STEPS: TicketStep[] = [
  { title: "Demande envoyée" },
  { title: "Technicien trouvé", technician: { firstName: "Julien", lastName: "Marchand" } },
  { title: "Arrivée sur place" },
  { title: "Diagnostic envoyé" },
  { title: "Devis reçu" },
];

/** Début de la première étape, puis durée du tour de chaque étape (ms). */
const START = 500;
const STEP = 1100;

export function InterventionTicket() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    // L'attribut est posé directement sur le nœud : lancer l'animation ne demande aucun nouveau rendu.
    const play = () => node.setAttribute("data-play", "");
    // Sans IntersectionObserver, l'animation part tout de suite.
    if (typeof IntersectionObserver === "undefined") {
      play();
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          play();
          observer.disconnect();
        }
      },
      { threshold: 0.4 },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={ref} className="ticket rounded-xl border border-border bg-card">
      <div className="border-b border-dashed border-input px-5 py-4">
        <p className="font-heading font-medium">Bon d&apos;intervention</p>
      </div>

      <div className="border-b border-border px-5 py-4">
        <p className="font-medium">Four mixte, 10 niveaux</p>
        <p className="text-sm text-muted-foreground">Cuisine principale · ne chauffe plus</p>
      </div>

      <ol className="px-5 py-5">
        {STEPS.map((step, index) => {
          const last = index === STEPS.length - 1;
          const at = START + index * STEP;
          return (
            <li
              key={step.title}
              data-last={last ? "" : undefined}
              className="relative grid grid-cols-[auto_1fr] items-center gap-x-4 pb-6 last:pb-0"
              style={{ "--at": `${at}ms`, "--next": `${at + STEP}ms` } as CSSProperties}
            >
              {last ? null : <span aria-hidden="true" className="ticket-rail absolute top-5 bottom-1 left-1 w-px bg-input" />}
              <span aria-hidden="true" className="ticket-dot relative size-2" />
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="ticket-title font-medium">{step.title}</span>
                {step.technician ? (
                  <span className="inline-flex items-center gap-2 text-sm text-muted-foreground">
                    <Avatar firstName={step.technician.firstName} lastName={step.technician.lastName} size="sm" />
                    {step.technician.firstName} {step.technician.lastName.charAt(0)}.
                  </span>
                ) : null}
              </span>
            </li>
          );
        })}
      </ol>

      <p className="flex items-center gap-2 border-t border-dashed border-input px-5 py-4 text-sm text-muted-foreground tabular-nums">
        <Clock aria-hidden="true" className="size-4 shrink-0" />
        1 h 30 depuis l&apos;envoi de la demande
      </p>
    </div>
  );
}
