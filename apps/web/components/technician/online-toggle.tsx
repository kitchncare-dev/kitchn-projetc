"use client";

import { useEffect, useTransition } from "react";

import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import type { OnlineStatus } from "@/lib/technician/coverage";
import { heartbeatPresence, setOnlineStatus } from "@/lib/technician/online-actions";
import { setOnlineSnapshot, useOnlineStatus } from "@/lib/technician/online-store";
import { cn } from "@/lib/utils";

// Interrupteur « En ligne / Hors ligne » de l'en-tête (F14, 2026-12-10). Confirmé en ligne : l'état affiché est
// celui que l'API a enregistré, jamais une supposition (ADR 0013).
// - Pendant ses horaires déclarés, le technicien est en ligne d'office ; l'interrupteur le met en pause jusqu'à la
//   fin de la plage.
// - Hors horaires, il passe en ligne pour 30 min ; tant que l'application est ouverte et visible, un signal
//   d'activité toutes les 5 min prolonge ce délai. Un délai écoulé n'est jamais rétabli (oubli la nuit).

const HEARTBEAT_MS = 5 * 60_000;
const timeFormat = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

/** « jusqu'à 18:00 » quand l'état a une fin connue. */
function untilText(status: OnlineStatus): string | null {
  if (status.online && status.until) return `jusqu’à ${timeFormat.format(new Date(status.until))}`;
  if (!status.online && status.paused_until) return `pause jusqu’à ${timeFormat.format(new Date(status.paused_until))}`;
  return null;
}

/** Réponse d'une action serveur réussie, sans son drapeau `ok`. */
export function withoutOk(result: { ok: true } & OnlineStatus): OnlineStatus {
  return {
    online: result.online,
    source: result.source,
    until: result.until,
    paused_until: result.paused_until,
    changed_at: result.changed_at,
  };
}

export function OnlineToggle({ initial }: { initial: OnlineStatus }) {
  // Copie partagée avec les pages : T11 peut passer en ligne avant d'accepter, l'en-tête suit.
  const status = useOnlineStatus(initial) ?? initial;
  const setStatus = setOnlineSnapshot;
  const [pending, startTransition] = useTransition();
  const offline = useIsOffline();
  const online = status.online;

  // Activité (page visible, réseau) et fin de l'état connu : relecture par le signal d'activité, qui ne prolonge
  // qu'un passage en ligne encore valable.
  useEffect(() => {
    if (offline) return;
    let cancelled = false;
    const beat = async () => {
      if (document.visibilityState !== "visible") return;
      const result = await heartbeatPresence();
      if (!cancelled && result.ok) setStatus(withoutOk(result));
    };
    const interval = window.setInterval(() => void beat(), HEARTBEAT_MS);
    const onVisible = () => void beat();
    document.addEventListener("visibilitychange", onVisible);
    const end = status.online ? status.until : status.paused_until;
    const delay = end ? new Date(end).getTime() - Date.now() + 1000 : null;
    const timeout = delay !== null && delay > 0 && delay < 2 ** 31 ? window.setTimeout(() => void beat(), delay) : null;
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisible);
      if (timeout !== null) window.clearTimeout(timeout);
    };
  }, [offline, setStatus, status.online, status.until, status.paused_until]);

  function toggle() {
    if (pending || offline) return;
    const next = !online;
    startTransition(async () => {
      const result = await setOnlineStatus(next);
      if (!result.ok) {
        toast({ tone: "error", title: "Statut inchangé", description: result.message });
        return;
      }
      const saved = withoutOk(result);
      setStatus(saved);
      const end = untilText(saved);
      toast({
        title: saved.online ? "Vous êtes en ligne" : "Vous êtes hors ligne",
        description: saved.online
          ? saved.source === "HOURS"
            ? `Vous êtes prévenu de chaque nouvelle demande pendant vos horaires${end ? `, ${end}` : ""}.`
            : `Vous êtes prévenu de chaque nouvelle demande ${end ?? "pendant 30 min"}, prolongé tant que l’application est ouverte.`
          : `Les demandes restent visibles dans vos propositions, sans notification. Passez en ligne pour en accepter une.${saved.paused_until ? ` Vous repassez en ligne à la fin de la pause (${timeFormat.format(new Date(saved.paused_until))}).` : ""}`,
      });
    });
  }

  const end = untilText(status);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={online}
      aria-busy={pending || undefined}
      aria-label={end ? `En ligne, ${end}` : "En ligne"}
      disabled={offline}
      title={offline ? "Connexion nécessaire pour changer de statut" : (end ?? undefined)}
      onClick={toggle}
      className={cn(
        "inline-flex min-h-11 items-center gap-2 rounded-md cursor-pointer px-1.5 text-sm font-semibold hover:bg-secondary sm:px-2",
        (pending || offline) && "opacity-60",
        offline && "cursor-not-allowed",
      )}
    >
      {/* Le libellé suit l'état (« En ligne » / « Hors ligne ») ; l'interrupteur et aria-checked le confirment. */}
      <span
        aria-hidden="true"
        className={cn(
          "relative inline-flex h-6 w-10 shrink-0 items-center rounded-full border-[1.5px] transition-colors duration-100",
          online ? "border-success bg-success" : "border-input bg-transparent",
        )}
      >
        <span
          className={cn(
            "absolute size-4 rounded-full transition-transform duration-100",
            online ? "translate-x-[19px] bg-background" : "translate-x-0.5 bg-input",
          )}
        />
      </span>
      <span aria-hidden="true" className="flex flex-col items-start leading-tight">
        {online ? "En ligne" : "Hors ligne"}
        {end ? <span className="hidden text-sm font-normal text-muted-foreground tabular-nums sm:block">{end}</span> : null}
      </span>
    </button>
  );
}
