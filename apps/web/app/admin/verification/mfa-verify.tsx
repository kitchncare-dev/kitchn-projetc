"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { recoverMfa, verifyMfaCode } from "@/lib/admin/mfa-actions";
import { ADMIN_HOME, ADMIN_SECURITY } from "@/lib/admin/platform";
import { useIsOffline } from "@/lib/offline/connection";
import { safeNextPath } from "@/lib/safe-redirect";

// A02 : code du second facteur pour la session, ou phrase de secours (téléphone perdu : le second facteur
// est désactivé et doit être réactivé).

/** Retour après validation : seulement une adresse de l'administration. */
function nextPath(suite: string | null) {
  const next = safeNextPath(suite, ADMIN_HOME);
  return /^\/admin(\/|\?|$)/.test(next) && !next.startsWith("/admin/verification") ? next : ADMIN_HOME;
}

export function MfaVerify() {
  const router = useRouter();
  const suite = useSearchParams().get("suite");
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"code" | "phrase">("code");
  const [value, setValue] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const busy = pending || offline;

  function submit() {
    setMessage(null);
    startTransition(async () => {
      if (mode === "code") {
        const result = await verifyMfaCode(value);
        if (!result.ok) return setMessage(result.message);
        // Même adresse possible (page rendue après la connexion) : relire pour quitter le formulaire.
        router.replace(nextPath(suite));
        router.refresh();
      } else {
        const result = await recoverMfa(value);
        if (!result.ok) return setMessage(result.message);
        router.replace(ADMIN_SECURITY);
      }
    });
  }

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {mode === "code" ? (
        <TextField
          key="code"
          label="Code à 6 chiffres"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={7}
          isRequired
          autoFocus
          value={value}
          onChange={setValue}
        />
      ) : (
        <TextField
          key="phrase"
          label="Phrase de secours"
          description="Le second facteur sera désactivé : vous le réactiverez ensuite."
          autoComplete="off"
          maxLength={60}
          isRequired
          autoFocus
          value={value}
          onChange={setValue}
        />
      )}
      <ActionNotes offline={offline} what="valider" message={message} />
      <Button
        type="submit"
        size="touch"
        className="w-full sm:w-auto sm:self-start"
        isDisabled={busy || (mode === "code" ? value.replace(/\s/g, "").length !== 6 : value.trim().length < 20)}
       isPending={pending}>
        {pending ? "Vérification…" : "Valider"}
      </Button>
      <Button
        variant="ghost"
        size="touch"
        className="-ml-5 self-start"
        isDisabled={pending}
        onPress={() => {
          setMode(mode === "code" ? "phrase" : "code");
          setValue("");
          setMessage(null);
        }}
      >
        {mode === "code" ? "Utiliser la phrase de secours" : "Utiliser un code"}
      </Button>
    </form>
  );
}
