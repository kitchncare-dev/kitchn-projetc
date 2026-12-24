"use client";

import {
  startTransition,
  useActionState,
  useState,
  type FormEvent,
} from "react";

import { Outcome } from "@/components/site/outcome";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";

import { requestPasswordReset, type ForgotState } from "./actions";

const initialState: ForgotState = { status: "idle", message: "", email: "" };

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(
    requestPasswordReset,
    initialState,
  );
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [seenState, setSeenState] = useState(state);
  const [retry, setRetry] = useState(false);

  // Nouvelle réponse du serveur : son message s'affiche sous le champ.
  if (state !== seenState) {
    setSeenState(state);
    setError(state.status === "error" ? state.message : "");
    setRetry(false);
  }
  const sent = state.status === "sent" && !retry;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (email.trim() === "") {
      setError("Saisissez l'adresse e-mail de votre compte.");
      event.currentTarget
        .querySelector<HTMLInputElement>('input[name="email"]')
        ?.focus();
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  if (sent) {
    return (
      <Outcome tone="done" title="Consultez votre messagerie">
        <p>
          Si un compte Kitchn existe avec l&apos;adresse <span className="font-medium text-foreground">{state.email}</span>, un
          lien pour choisir un nouveau mot de passe vient de lui être envoyé. Il est valable 30 minutes et ne sert qu&apos;une
          fois.
        </p>
        <p>
          Rien reçu après quelques minutes ? Regardez dans les courriers indésirables, ou{" "}
          <button
            type="button"
            onClick={() => {
              setEmail(state.email);
              setRetry(true);
            }}
            className="cursor-pointer text-anchor"
          >
            refaites une demande
          </button>
          .
        </p>
      </Outcome>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-6">
      <TextField
        label="Adresse e-mail"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="username"
        isRequired
        value={email}
        onChange={(value) => {
          setEmail(value);
          setError("");
        }}
        errorMessage={error}
      />
      <Button type="submit" size="touch" isDisabled={pending} isPending={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Envoi en cours" : "Recevoir un lien"}
      </Button>
    </form>
  );
}
