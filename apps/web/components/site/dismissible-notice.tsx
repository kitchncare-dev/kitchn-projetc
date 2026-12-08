"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";

import { hideNotice } from "@/lib/notices/actions";
import { hideLabel, type NoticeKey } from "@/lib/notices/config";
import { cn } from "@/lib/utils";

/**
 * Rappel dans la page, qu'on peut masquer (docs/web/direction-artistique.md, règle 4) : il disparaît tout de suite
 * et revient après le délai du rappel (`lib/notices/config.ts`).
 */
export function DismissibleNotice({
  notice,
  muted = false,
  className,
  children,
}: {
  notice: NoticeKey;
  /** Filet neutre et texte atténué (rappel secondaire) au lieu du filet de couleur. */
  muted?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const label = hideLabel(notice);
  return (
    <div role="status" className={cn(
        "flex items-start gap-2 border-l-2 pl-3 text-sm",
        muted ? "border-border text-muted-foreground" : "border-primary",
        className,
      )}>
      <p className="min-w-0 flex-1 py-3">{children}</p>
      <button
        type="button"
        aria-label={label}
        title={label}
        onClick={() => {
          setHidden(true);
          // Sans réseau, le rappel reviendra au prochain chargement : rien d'autre à faire.
          void hideNotice(notice).catch(() => undefined);
        }}
        className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
