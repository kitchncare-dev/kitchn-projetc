"use client";

import { startTransition, useActionState, useId, useRef, useState, type FormEvent } from "react";

import { Outcome } from "@/components/site/outcome";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";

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
  const alertId = useId();

  // Nouvelle réponse du serveur : ses erreurs s'affichent sous les champs.
  if (state !== seenState) {
    setSeenState(state);
    setErrors(state.errors);
    setAgain(false);
    if (state.status === "sent") setValues(EMPTY);
  }
  const sent = state.status === "sent" && !again;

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
      <Outcome
        tone="done"
        title="Message envoyé"
        action={
          <Button variant="outline" size="touch" onPress={() => setAgain(true)}>
            Écrire un autre message
          </Button>
        }
      >
        <p>
          Merci, nous avons bien reçu votre message. Nous vous répondrons à l&apos;adresse{" "}
          <span className="font-medium text-foreground">{state.values.email}</span>.
        </p>
      </Outcome>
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
      <div id={alertId} role="alert" className={generalError ? undefined : "hidden"}>
        {generalError ? <Notice tone="danger">{generalError}</Notice> : null}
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
      <Button type="submit" size="touch" isDisabled={pending} isPending={pending} className="w-full sm:w-auto sm:self-start">
        {pending ? "Envoi en cours" : "Envoyer le message"}
      </Button>
    </form>
  );
}
