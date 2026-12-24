"use client";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { renewStartCode } from "@/lib/customer/request-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { cn } from "@/lib/utils";

// R03, code de démarrage (F14, F16) : visible dès qu'un technicien a accepté. Le technicien le saisit pour valider
// son arrivée sans attendre les minutes de présence sur place, puis, pour une intervention planifiée, pour démarrer au créneau.
// Usage unique : un nouveau code s'affiche après chaque usage. Un nouveau code remplace l'ancien et débloque la
// saisie après trop d'erreurs. Confirmé en ligne (ADR 0013).

const PURPOSE_TEXT = {
  ARRIVAL: {
    label: "À donner au technicien à son arrivée",
    help: (minutes: number) =>
      `Il valide ainsi son arrivée tout de suite ; sans code, elle est validée après ${minutes} minutes sur place.`,
  },
  SCHEDULED_START: {
    label: "À donner au technicien au rendez-vous",
    help: (minutes: number) =>
      `Il démarre ainsi la réparation ; sans code, il peut démarrer après ${minutes} minutes sur place.`,
  },
} as const;

export function StartCode({
  requestId,
  code,
  locked,
  purpose,
  presenceMinutes,
  canRenew,
}: {
  requestId: string;
  code: string;
  locked: boolean;
  purpose: keyof typeof PURPOSE_TEXT;
  presenceMinutes: number;
  canRenew: boolean;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const text = PURPOSE_TEXT[purpose];
  return (
    <div className="flex flex-col gap-4">
      <p className="flex gap-1.5" aria-label={`Code de démarrage : ${code.split("").join(" ")}`} role="img">
        {code.split("").map((digit, index) => (
          <span
            key={index}
            aria-hidden="true"
            className={cn(
              "flex h-14 w-11 items-center justify-center rounded-md border-[1.5px] font-heading text-3xl font-extrabold",
              locked ? "border-border text-muted-foreground line-through" : "border-foreground",
            )}
          >
            {digit}
          </span>
        ))}
      </p>
      {locked ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          Bloqué après 5 erreurs de saisie. Créez un nouveau code et donnez-le au technicien.
        </p>
      ) : (
        <p className="max-w-prose text-sm text-muted-foreground">
          {text.label}. {text.help(presenceMinutes)}
        </p>
      )}
      <ActionNotes offline={offline} what="changer le code" message={message} />
      {canRenew ? (
        <Button
          variant={locked ? "default" : "secondary"}
          size={locked ? "touch" : "default"}
          className="self-start"
          isDisabled={busy}
          isPending={pending}
          onPress={() => run(() => renewStartCode(requestId), "Nouveau code créé")}
        >
          {pending ? "Création…" : "Nouveau code"}
        </Button>
      ) : null}
    </div>
  );
}
