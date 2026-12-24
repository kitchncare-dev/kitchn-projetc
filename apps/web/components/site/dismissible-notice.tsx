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
  /** Rappel secondaire : fond inox et texte atténué. */
  muted?: boolean;
  className?: string;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const label = hideLabel(notice);
  return (
    <div role="status" className={cn(
        "flex items-start gap-2 rounded-xl pl-4",
        muted ? "bg-muted text-sm text-muted-foreground" : "bg-info-soft",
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
        className="flex size-11 shrink-0 items-center justify-center cursor-pointer rounded-md text-muted-foreground hover:text-foreground"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
