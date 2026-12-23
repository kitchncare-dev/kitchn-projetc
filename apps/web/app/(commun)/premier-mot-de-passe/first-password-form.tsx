"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { changePassword } from "@/lib/account/account-actions";
import { PASSWORD_HINT, PASSWORD_MESSAGE, PASSWORD_MIN_LENGTH, isPasswordValid } from "@/lib/auth/password";
import { useIsOffline } from "@/lib/offline/connection";

// Formulaire du premier mot de passe : le provisoire, puis le nouveau deux fois. Confirmé en ligne (ADR 0013) ;
// l'API vérifie la règle et le mot de passe provisoire, ses messages s'affichent sous les champs.

export function FirstPasswordForm({ next }: { next: string }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [weak, setWeak] = useState(false);
  const [mismatch, setMismatch] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<Partial<Record<string, string>>>({});

  return (
    <form
      className="flex flex-col gap-6"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!isPasswordValid(password)) {
          setWeak(true);
          return;
        }
        if (password !== confirm) {
          setMismatch(true);
          return;
        }
        setMessage(null);
        setFields({});
        startTransition(async () => {
          const result = await changePassword(current, password);
          if (result.ok) {
            router.replace(next);
            router.refresh();
            return;
          }
          setMessage(result.message);
          setFields(result.fields ?? {});
        });
      }}
    >
      <TextField
        label="Mot de passe provisoire"
        isRequired
        type="password"
        autoComplete="current-password"
        value={current}
        onChange={setCurrent}
        description="Celui que votre responsable vous a transmis."
        errorMessage={fields.current_password}
      />
      <TextField
        label="Nouveau mot de passe"
        isRequired
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        description={PASSWORD_HINT}
        value={password}
        onChange={(value) => {
          setPassword(value);
          if (isPasswordValid(value)) setWeak(false);
        }}
        errorMessage={weak ? PASSWORD_MESSAGE : fields.new_password}
      />
      <TextField
        label="Confirmer le nouveau mot de passe"
        isRequired
        type="password"
        autoComplete="new-password"
        value={confirm}
        onChange={(value) => {
          setConfirm(value);
          setMismatch(false);
        }}
        errorMessage={mismatch ? "Les deux mots de passe ne correspondent pas." : undefined}
      />
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Vous êtes hors ligne : reconnectez-vous à Internet pour enregistrer votre mot de passe.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm text-destructive">
          {message}
        </p>
      ) : null}
      <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={offline || pending} isPending={pending}>
        {pending ? "Enregistrement…" : "Enregistrer et continuer"}
      </Button>
    </form>
  );
}
