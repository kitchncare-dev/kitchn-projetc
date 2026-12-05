"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import { LoaderCircle, MailCheck } from "lucide-react";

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
  const doneRef = useRef<HTMLHeadingElement>(null);

  // Nouvelle réponse du serveur : son message s'affiche sous le champ.
  if (state !== seenState) {
    setSeenState(state);
    setError(state.status === "error" ? state.message : "");
    setRetry(false);
  }
  const sent = state.status === "sent" && !retry;

  useEffect(() => {
    if (sent) doneRef.current?.focus();
  }, [sent]);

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
      <section aria-labelledby="lien-envoye" className="flex flex-col gap-4">
        <MailCheck aria-hidden="true" className="size-8 text-primary" />
        <h2
          id="lien-envoye"
          ref={doneRef}
          tabIndex={-1}
          className="text-2xl font-semibold outline-none"
        >
          Consultez votre messagerie
        </h2>
        <p className="text-muted-foreground">
          Si un compte Kitchn existe avec l&apos;adresse{" "}
          <span className="font-medium text-foreground">{state.email}</span>, un
          lien pour choisir un nouveau mot de passe vient de lui être envoyé. Il
          est valable 30 minutes et ne sert qu&apos;une fois.
        </p>
        <p className="text-muted-foreground">
          Rien reçu après quelques minutes ? Regardez dans les courriers
          indésirables, ou{" "}
          <button
            type="button"
            onClick={() => {
              setEmail(state.email);
              setRetry(true);
            }}
            className="font-medium text-primary underline underline-offset-4"
          >
            refaites une demande
          </button>
          .
        </p>
      </section>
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
        description="Celle avec laquelle vous vous connectez."
      />
      <Button
        type="submit"
        size="touch"
        isDisabled={pending}
        className="w-full"
      >
        {pending ? (
          <>
            <LoaderCircle
              aria-hidden="true"
              data-icon="inline-start"
              className="animate-spin"
            />
            Envoi en cours
          </>
        ) : (
          "Recevoir un lien"
        )}
      </Button>
    </form>
  );
}
