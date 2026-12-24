"use client";

import { Suspense, useActionState, useId, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";

import { Button } from "@/components/ui/button";
import { controlClass } from "@/components/ui/control";
import { Notice } from "@/components/ui/notice";
import { PasswordToggle } from "@/components/ui/password-toggle";
import { cn } from "@/lib/utils";

import { login, type LoginState } from "./actions";

const initialState: LoginState = { error: "", email: "" };

/** Adresse de retour (`?suite=`), lue dans l'URL côté navigateur. */
function NextPathField() {
  const searchParams = useSearchParams();
  return <input type="hidden" name="suite" value={searchParams.get("suite") ?? ""} />;
}

export function LoginForm() {
  const [state, formAction, pending] = useActionState(login, initialState);
  const [showPassword, setShowPassword] = useState(false);
  const errorId = useId();
  const hasError = state.error !== "";

  return (
    <form action={formAction} noValidate className="flex flex-col gap-5" aria-describedby={hasError ? errorId : undefined}>
      <Suspense fallback={<input type="hidden" name="suite" value="" />}>
        <NextPathField />
      </Suspense>

      <div className="flex flex-col gap-2">
        <label htmlFor="email" className="text-sm font-medium">
          Adresse e-mail
        </label>
        <input
          id="email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          defaultValue={state.email}
          aria-invalid={hasError || undefined}
          className={controlClass}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <label htmlFor="password" className="text-sm font-medium">
            Mot de passe
          </label>
          <Link
            href="/mot-de-passe-oublie"
            className="-my-3 inline-flex min-h-11 items-center text-sm text-anchor"
          >
            Mot de passe oublié
          </Link>
        </div>
        <div className="relative">
          <input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            required
            aria-invalid={hasError || undefined}
            className={cn(controlClass, "pr-14")}
          />
          <PasswordToggle visible={showPassword} onToggle={() => setShowPassword((value) => !value)} />
        </div>
      </div>

      <div id={errorId} role="alert">
        {hasError ? <Notice tone="danger">{state.error}</Notice> : null}
      </div>

      <Button type="submit" size="touch" isDisabled={pending} isPending={pending} className="w-full">
        {pending ? "Connexion en cours" : "Se connecter"}
      </Button>
    </form>
  );
}
