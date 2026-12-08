"use client";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { renewStartCode } from "@/lib/customer/request-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// R03, code de démarrage (F16) : le restaurateur le donne au technicien à son arrivée au créneau planifié.
// Un nouveau code remplace l'ancien et débloque le démarrage après trop d'erreurs. Confirmé en ligne (ADR 0013).

export function StartCode({
  quoteId,
  code,
  locked,
  canRenew,
}: {
  quoteId: string;
  code: string;
  locked: boolean;
  canRenew: boolean;
}) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  return (
    <div className="flex flex-col gap-3 border-l-2 border-primary pl-4">
      <div>
        <p className="text-sm text-muted-foreground">Code à donner au technicien à son arrivée</p>
        <p
          className="text-2xl font-semibold tracking-widest tabular-nums"
          aria-label={`Code de démarrage : ${code.split("").join(" ")}`}
        >
          {code.slice(0, 3)} {code.slice(3)}
        </p>
        {locked ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            Bloqué après trop d&apos;erreurs. Créez un nouveau code.
          </p>
        ) : null}
      </div>
      <ActionNotes offline={offline} what="changer le code" message={message} />
      {canRenew ? (
        <Button
          variant={locked ? "default" : "outline"}
          size="touch"
          className="self-start"
          isDisabled={busy}
          onPress={() => run(() => renewStartCode(quoteId), "Nouveau code créé")}
         isPending={pending}>
          {pending ? "Création…" : "Nouveau code"}
        </Button>
      ) : null}
    </div>
  );
}
