"use client";

import { startTransition, useActionState, useEffect, useId, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, MailCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { cn } from "@/lib/utils";

import { sendContactMessage } from "./actions";
import { validateContact, type ContactField, type ContactState, type ContactValues } from "./validation";

const EMPTY: ContactValues = { name: "", email: "", subject: "", message: "" };
const initialState: ContactState = { status: "idle", message: "", errors: {}, values: EMPTY };
const FIELD_ORDER: ContactField[] = ["name", "email", "subject", "message"];

export function ContactForm() {
  const [state, formAction, pending] = useActionState(sendContactMessage, initialState);
  const [values, setValues] = useState<ContactValues>(EMPTY);
  const [errors, setErrors] = useState<ContactState["errors"]>({});
  const [seenState, setSeenState] = useState(state);
  const [again, setAgain] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const doneRef = useRef<HTMLHeadingElement>(null);
  const alertId = useId();

  // Nouvelle réponse du serveur : ses erreurs s'affichent sous les champs.
  if (state !== seenState) {
    setSeenState(state);
    setErrors(state.errors);
    setAgain(false);
    if (state.status === "sent") setValues(EMPTY);
  }
  const sent = state.status === "sent" && !again;

  useEffect(() => {
    if (sent) doneRef.current?.focus();
  }, [sent]);

  function update(field: ContactField, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = Object.fromEntries(FIELD_ORDER.map((field) => [field, values[field].trim()])) as ContactValues;
    const found = validateContact(trimmed);
    if (Object.keys(found).length > 0) {
      setErrors(found);
      const first = FIELD_ORDER.find((field) => found[field]);
      formRef.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus();
      return;
    }
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  if (sent) {
    return (
      <section aria-labelledby="message-envoye" className="flex flex-col gap-4">
        <MailCheck aria-hidden="true" className="size-8 text-primary" />
        <h2 id="message-envoye" ref={doneRef} tabIndex={-1} className="text-2xl font-semibold outline-none">
          Message envoyé
        </h2>
        <p className="max-w-prose text-muted-foreground">
          Merci, nous avons bien reçu votre message. Nous vous répondrons à l&apos;adresse{" "}
          <span className="font-medium text-foreground">{state.values.email}</span>.
        </p>
        <p>
          <button
            type="button"
            onClick={() => setAgain(true)}
            className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4"
          >
            Écrire un autre message
          </button>
        </p>
      </section>
    );
  }

  const generalError = state.status === "error" && !again ? state.message : "";

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit}
      noValidate
      className="flex flex-col gap-6"
      aria-describedby={generalError ? alertId : undefined}
    >
      <div
        id={alertId}
        role="alert"
        className={cn(
          "rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive",
          !generalError && "hidden",
        )}
      >
        {generalError}
      </div>
      <TextField
        label="Nom"
        name="name"
        autoComplete="name"
        isRequired
        maxLength={120}
        value={values.name}
        onChange={(value) => update("name", value)}
        errorMessage={errors.name}
      />
      <TextField
        label="Adresse e-mail"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        isRequired
        maxLength={254}
        description="Nous vous répondrons à cette adresse."
        value={values.email}
        onChange={(value) => update("email", value)}
        errorMessage={errors.email}
      />
      <TextField
        label="Objet"
        name="subject"
        isRequired
        maxLength={150}
        value={values.subject}
        onChange={(value) => update("subject", value)}
        errorMessage={errors.subject}
      />
      <TextField
        label="Message"
        name="message"
        multiline
        isRequired
        maxLength={5000}
        inputClassName="min-h-40"
        value={values.message}
        onChange={(value) => update("message", value)}
        errorMessage={errors.message}
      />
      <Button type="submit" size="touch" isDisabled={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? (
          <>
            <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
            Envoi en cours
          </>
        ) : (
          "Envoyer le message"
        )}
      </Button>
    </form>
  );
}
