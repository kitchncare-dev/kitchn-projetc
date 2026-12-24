"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";

import { Lamp, type StatusTone } from "@/components/ui/status";

// Résultat d'une page d'entrée (message envoyé, lien expiré, compte créé) : il remplace le formulaire et prend le focus,
// pour être lu aussitôt par un lecteur d'écran.

export function Outcome({
  tone,
  title,
  action,
  children,
}: {
  tone: StatusTone;
  title: string;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const id = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} ref={headingRef} tabIndex={-1} className="flex items-start gap-3 text-2xl font-bold outline-none">
        <span className="flex h-[1lh] items-center">
          <Lamp tone={tone} className="size-5" />
        </span>
        {title}
      </h2>
      {children ? <div className="flex flex-col gap-3 text-muted-foreground">{children}</div> : null}
      {action ? <div className="mt-2 flex flex-col gap-3 sm:flex-row [&>*]:w-full sm:[&>*]:w-auto">{action}</div> : null}
    </section>
  );
}
