"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { changePassword } from "@/lib/account/account-actions";
import { PASSWORD_HINT, PASSWORD_MESSAGE, PASSWORD_MIN_LENGTH, isPasswordValid } from "@/lib/auth/password";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Mot de passe (P12) : l'ancien est exigé ; les autres appareils sont déconnectés par l'API. Confirmé en ligne.

export function PasswordForm() {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const [weak, setWeak] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!isPasswordValid(next)) {
          setWeak(true);
          return;
        }
        if (next !== confirm) {
          setMismatch(true);
          return;
        }
        setMismatch(false);
        run(() => changePassword(current, next), "Mot de passe changé", () => {
          setCurrent("");
          setNext("");
          setConfirm("");
        });
      }}
    >
      <TextField
        label="Mot de passe actuel"
        isRequired
        type="password"
        autoComplete="current-password"
        value={current}
        onChange={setCurrent}
        errorMessage={fields.current_password}
      />
      <TextField
        label="Nouveau mot de passe"
        isRequired
        type="password"
        autoComplete="new-password"
        minLength={PASSWORD_MIN_LENGTH}
        description={PASSWORD_HINT}
        value={next}
        onChange={(value) => {
          setNext(value);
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
      <p className="text-sm text-muted-foreground">Vos autres appareils seront déconnectés.</p>
      <ActionNotes offline={offline} what="changer le mot de passe" message={message} />
      <Button type="submit" size="touch" variant="outline" className="w-full sm:w-auto sm:self-start" isDisabled={busy} isPending={pending}>
        {pending ? "Changement…" : "Changer le mot de passe"}
      </Button>
    </form>
  );
}
