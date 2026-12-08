"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { TextField } from "@/components/ui/field";
import { startMfaSetup, verifyMfaCode } from "@/lib/admin/mfa-actions";
import { ADMIN_HOME } from "@/lib/admin/platform";
import { useIsOffline } from "@/lib/offline/connection";

// A01 : activer le second facteur. Clé à ajouter dans l'application, premier code, puis phrase de secours
// affichée une seule fois. Tout reste dans l'état du composant : rien n'est gardé sur l'appareil.

type Step = { kind: "start" } | { kind: "code"; secret: string; otpauth: string } | { kind: "phrase"; phrase: string };

export function MfaSetup() {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [step, setStep] = useState<Step>({ kind: "start" });
  const [code, setCode] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const busy = pending || offline;

  function start() {
    setMessage(null);
    startTransition(async () => {
      const result = await startMfaSetup();
      if (!result.ok) return setMessage(result.message);
      setStep({ kind: "code", secret: result.data.secret, otpauth: result.data.otpauth_url });
    });
  }

  function verify() {
    setMessage(null);
    startTransition(async () => {
      const result = await verifyMfaCode(code);
      if (!result.ok) return setMessage(result.message);
      if (result.data.recovery_phrase) setStep({ kind: "phrase", phrase: result.data.recovery_phrase });
      else router.replace(ADMIN_HOME);
    });
  }

  if (step.kind === "phrase")
    return (
      <div className="flex flex-col gap-4">
        <h2 className="text-xl font-semibold">Phrase de secours</h2>
        <p className="text-muted-foreground">Notez-la hors ligne : elle ne sera plus affichée. Elle sert si vous perdez votre téléphone.</p>
        <p className="rounded-md border border-border px-4 py-3 font-mono text-lg break-all">{step.phrase}</p>
        <Button size="touch" className="w-full sm:w-auto sm:self-start" onPress={() => router.replace(ADMIN_HOME)}>
          J&apos;ai noté la phrase
        </Button>
      </div>
    );

  if (step.kind === "code")
    return (
      <form
        className="flex flex-col gap-4"
        onSubmit={(event) => {
          event.preventDefault();
          verify();
        }}
      >
        <p>Ajoutez cette clé dans votre application d&apos;authentification :</p>
        <p className="rounded-md border border-border px-4 py-3 font-mono text-lg break-all">
          {step.secret.match(/.{1,4}/g)?.join(" ")}
        </p>
        <a href={step.otpauth} className={buttonVariants({ variant: "outline", size: "touch", className: "w-full sm:w-auto sm:self-start" })}>
          Ouvrir l&apos;application
        </a>
        <TextField label="Code à 6 chiffres" inputMode="numeric" autoComplete="one-time-code" maxLength={7} isRequired value={code} onChange={setCode} />
        <ActionNotes offline={offline} what="activer le second facteur" message={message} />
        <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={busy || code.replace(/\s/g, "").length !== 6}>
          {pending ? "Vérification…" : "Valider"}
        </Button>
      </form>
    );

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground">Obligatoire pour l&apos;administration. Il faut une application d&apos;authentification sur votre téléphone.</p>
      <ActionNotes offline={offline} what="activer le second facteur" message={message} />
      <Button size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={busy} onPress={start}>
        {pending ? "Préparation…" : "Activer"}
      </Button>
    </div>
  );
}
