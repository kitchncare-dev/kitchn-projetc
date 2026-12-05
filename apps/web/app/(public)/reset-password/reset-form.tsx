"use client";

import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CircleCheck, LoaderCircle, TriangleAlert } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { PasswordToggle } from "@/components/ui/password-toggle";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/password";

import { confirmPasswordReset, type ResetState } from "./actions";

const initialState: ResetState = { status: "idle", message: "" };

function Outcome({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => headingRef.current?.focus(), []);
  return (
    <section aria-labelledby="resultat" className="flex flex-col gap-4">
      {icon}
      <h2
        id="resultat"
        ref={headingRef}
        tabIndex={-1}
        className="text-2xl font-semibold outline-none"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

function InvalidLink({ missing }: { missing: boolean }) {
  return (
    <Outcome
      icon={
        <TriangleAlert aria-hidden="true" className="size-8 text-destructive" />
      }
      title={missing ? "Ce lien est incomplet" : "Ce lien n'est plus valable"}
    >
      <p className="text-muted-foreground">
        {missing
          ? "Ouvrez le lien directement depuis l'e-mail reçu, sans le recopier."
          : "Un lien de réinitialisation est valable 30 minutes et ne sert qu'une fois. Demandez-en un nouveau."}
      </p>
      <Link
        href="/mot-de-passe-oublie"
        className={buttonVariants({ size: "touch", className: "mt-4 w-full" })}
      >
        Recevoir un nouveau lien
      </Link>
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
        icon={
          <CircleCheck aria-hidden="true" className="size-8 text-primary" />
        }
        title="Votre mot de passe est changé"
      >
        <p className="text-muted-foreground">
          Par sécurité, vous êtes déconnecté de tous vos appareils.
          Connectez-vous avec votre nouveau mot de passe.
        </p>
        <Link
          href="/connexion"
          className={buttonVariants({
            size: "touch",
            className: "mt-4 w-full",
          })}
        >
          Se connecter
        </Link>
      </Outcome>
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      password.length < PASSWORD_MIN_LENGTH ||
      password.length > PASSWORD_MAX_LENGTH
    ) {
      setError(
        password === ""
          ? "Choisissez votre nouveau mot de passe."
          : `Choisissez un mot de passe de ${PASSWORD_MIN_LENGTH} à ${PASSWORD_MAX_LENGTH} caractères.`,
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
          if (error && value.length >= PASSWORD_MIN_LENGTH) setError("");
        }}
        errorMessage={error}
        description={`${PASSWORD_MIN_LENGTH} caractères au moins. Une phrase facile à retenir fait un bon mot de passe.`}
        addon={
          <PasswordToggle
            visible={visible}
            onToggle={() => setVisible((value) => !value)}
          />
        }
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
            Enregistrement en cours
          </>
        ) : (
          "Enregistrer le mot de passe"
        )}
      </Button>
    </form>
  );
}
