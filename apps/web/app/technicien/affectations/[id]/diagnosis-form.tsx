"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { ChoiceCard, choicePairClass } from "@/components/ui/choice-card";
import { TextField } from "@/components/ui/field";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { submitDiagnosis } from "@/lib/technician/mission-actions";

// T13, rapport rapide (F15) : envoyé une fois, avant le devis. Confirmé en ligne : il est transmis au client.

export function DiagnosisForm({ assignmentId }: { assignmentId: string }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [identified, setIdentified] = useState<boolean | null>(null);
  const [findings, setFindings] = useState("");
  const [errors, setErrors] = useState<{ identified?: string; findings?: string }>({});
  const [message, setMessage] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const found: typeof errors = {};
    if (identified === null) found.identified = "Indiquez si la cause est trouvée.";
    if (!findings.trim()) found.findings = "Décrivez ce que vous avez constaté.";
    setErrors(found);
    setMessage(null);
    if (Object.keys(found).length > 0 || identified === null) return;
    if (offline) {
      setMessage("Le rapport s’envoie avec du réseau. Votre texte reste dans le champ.");
      return;
    }
    startTransition(async () => {
      const result = await submitDiagnosis(assignmentId, { cause_identified: identified, findings: findings.trim() });
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      toast({ title: "Rapport envoyé", description: "Le client le voit dans le suivi de sa demande." });
      router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <fieldset className="flex flex-col gap-2" aria-describedby={errors.identified ? "cause-error" : undefined}>
        <legend className="mb-2 text-sm font-medium">La cause de la panne est-elle trouvée ?</legend>
        <div className={choicePairClass}>
          <ChoiceCard name="cause" value="yes" checked={identified === true} onChange={() => setIdentified(true)}>
            Oui
          </ChoiceCard>
          <ChoiceCard name="cause" value="no" checked={identified === false} onChange={() => setIdentified(false)}>
            Pas encore
          </ChoiceCard>
        </div>
        {errors.identified ? (
          <p id="cause-error" role="alert" className="text-sm text-destructive">
            {errors.identified}
          </p>
        ) : null}
      </fieldset>
      <TextField
        multiline
        label="Constat"
        description="Ce que vous avez vérifié et trouvé, en termes simples : le client le lira."
        value={findings}
        onChange={setFindings}
        maxLength={4000}
        errorMessage={errors.findings}
      />
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour envoyer le rapport. Votre texte reste dans le champ.
        </p>
      ) : null}
      <Button type="submit" size="touch" className="w-full sm:w-auto" isDisabled={pending || offline} isPending={pending}>
        {pending ? "Envoi…" : "Envoyer le rapport"}
      </Button>
    </form>
  );
}
