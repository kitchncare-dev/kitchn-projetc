"use client";

import { useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { changePassword } from "@/lib/account/account-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Mot de passe (P12) : l'ancien est exigé ; les autres appareils sont déconnectés par l'API. Confirmé en ligne.

const MIN_LENGTH = 12;

export function PasswordForm() {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirm, setConfirm] = useState("");
  const [mismatch, setMismatch] = useState(false);
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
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
        minLength={MIN_LENGTH}
        description={`${MIN_LENGTH} caractères au moins`}
        value={next}
        onChange={setNext}
        errorMessage={fields.new_password}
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
