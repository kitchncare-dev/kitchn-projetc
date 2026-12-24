"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Outcome } from "@/components/site/outcome";
import { Button, buttonVariants } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { PasswordToggle } from "@/components/ui/password-toggle";
import { PASSWORD_HINT, PASSWORD_MESSAGE, isPasswordValid } from "@/lib/auth/password";

import { confirmPasswordReset, type ResetState } from "./actions";

const initialState: ResetState = { status: "idle", message: "" };

function InvalidLink({ missing }: { missing: boolean }) {
  return (
    <Outcome
      tone="problem"
      title={missing ? "Ce lien est incomplet" : "Ce lien n'est plus valable"}
      action={
        <Link href="/mot-de-passe-oublie" className={buttonVariants({ size: "touch" })}>
          Recevoir un nouveau lien
        </Link>
      }
    >
      <p>
        {missing
          ? "Ouvrez le lien directement depuis l'e-mail reçu, sans le recopier."
          : "Un lien de réinitialisation est valable 30 minutes et ne sert qu'une fois. Demandez-en un nouveau."}
      </p>
    </Outcome>
  );
}

export function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [state, formAction, pending] = useActionState(
    confirmPasswordReset,
    initialState,
  );
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");
  const [seenState, setSeenState] = useState(state);

  if (state !== seenState) {
    setSeenState(state);
    setError(state.status === "error" ? state.message : "");
  }

  if (token === "") return <InvalidLink missing />;
  if (state.status === "invalid_link") return <InvalidLink missing={false} />;
  if (state.status === "done") {
    return (
      <Outcome
        tone="done"
        title="Votre mot de passe est changé"
        action={
          <Link href="/connexion" className={buttonVariants({ size: "touch" })}>
            Se connecter
          </Link>
        }
      >
        <p>
          Par sécurité, vous êtes déconnecté de tous vos appareils. Connectez-vous avec votre nouveau mot de passe.
        </p>
      </Outcome>
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isPasswordValid(password)) {
      setError(
        password === ""
          ? "Choisissez votre nouveau mot de passe."
          : PASSWORD_MESSAGE,
      );
      event.currentTarget
        .querySelector<HTMLInputElement>('input[name="new_password"]')
        ?.focus();
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <input type="hidden" name="token" value={token} />
      <TextField
        label="Nouveau mot de passe"
        name="new_password"
        type={visible ? "text" : "password"}
        autoComplete="new-password"
        isRequired
        value={password}
        onChange={(value) => {
          setPassword(value);
          if (error && isPasswordValid(value)) setError("");
        }}
        errorMessage={error}
        description={PASSWORD_HINT}
        addon={
          <PasswordToggle
            visible={visible}
            onToggle={() => setVisible((value) => !value)}
          />
        }
      />
      <Button type="submit" size="touch" isDisabled={pending} isPending={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Enregistrement en cours" : "Enregistrer le mot de passe"}
      </Button>
    </form>
  );
}
