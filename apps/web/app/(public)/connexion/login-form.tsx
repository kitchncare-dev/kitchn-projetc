"use client";

import { Suspense, useActionState, useId, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Eye, EyeOff, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

import { login, type LoginState } from "./actions";

const initialState: LoginState = { error: "", email: "" };

const fieldClass =
  "block h-12 w-full rounded-full border border-input bg-background px-5 text-base text-foreground outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20 aria-invalid:border-destructive transition-[border-color,box-shadow] duration-200 hover:border-foreground/60";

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
          className={fieldClass}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between gap-4">
          <label htmlFor="password" className="text-sm font-medium">
            Mot de passe
          </label>
          <Link
            href="/mot-de-passe-oublie"
            className="-my-3 inline-flex min-h-11 items-center text-sm text-primary underline-offset-4 hover:underline dark:underline"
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
            className={cn(fieldClass, "pr-12")}
          />
          <button
            type="button"
            onClick={() => setShowPassword((value) => !value)}
            aria-pressed={showPassword}
            aria-label={showPassword ? "Masquer le mot de passe" : "Afficher le mot de passe"}
            className="absolute inset-y-0 right-0 flex w-12 items-center justify-center rounded-r-md text-muted-foreground hover:text-foreground"
          >
            {showPassword ? <EyeOff aria-hidden="true" className="size-5" /> : <Eye aria-hidden="true" className="size-5" />}
          </button>
        </div>
      </div>

      <div
        id={errorId}
        role="alert"
        className={cn(
          "-mt-2 rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive",
          !hasError && "hidden",
        )}
      >
        {state.error}
      </div>

      <hr className="border-border" />

      <Button type="submit" size="touch" isDisabled={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
            Connexion en cours
          </>
        ) : (
          "Se connecter"
        )}
      </Button>
    </form>
  );
}
