"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, UserPlus } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import type { NewTeamTechnician, TeamTechnician } from "@/lib/technician/team";
import { addTeamTechnician, removeTeamTechnician, resetTeamPassword } from "@/lib/technician/team-actions";

// Gestion de l'équipe, confirmée en ligne (ADR 0013). Le mot de passe provisoire n'est gardé qu'en mémoire, le temps
// de le transmettre : il disparaît en quittant la page et ne peut plus être revu (en générer un autre au besoin).

const EMPTY: NewTeamTechnician = { first_name: "", last_name: "", email: "", phone: "" };

const STATUS: Record<string, string> = {
  ACCEPTED: "Actif",
  SUSPENDED: "Suspendu",
  REFUSED: "Refusé",
};

type Shown = { name: string; email: string; password: string };

function CredentialsNote({ shown, onClose }: { shown: Shown; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return (
    <section
      aria-labelledby="credentials-title"
      role="status"
      className="flex flex-col gap-3 rounded-xl border border-primary bg-accent p-4 sm:p-6"
    >
      <h2 id="credentials-title" className="text-lg font-semibold">
        Identifiants de {shown.name}
      </h2>
      <p className="text-sm text-muted-foreground">
        Transmettez-les maintenant : ce mot de passe provisoire ne sera plus affiché. À sa première connexion, {shown.name} en
        choisira un autre.
      </p>
      <dl className="grid gap-2 sm:grid-cols-[auto_1fr] sm:gap-x-6">
        <dt className="text-sm text-muted-foreground">Adresse e-mail</dt>
        <dd className="break-all font-medium">{shown.email}</dd>
        <dt className="text-sm text-muted-foreground">Mot de passe provisoire</dt>
        <dd className="font-mono text-lg font-medium tabular-nums">{shown.password}</dd>
      </dl>
      <div className="flex flex-wrap gap-3">
        <Button
          variant="outline"
          onPress={async () => {
            try {
              await navigator.clipboard.writeText(shown.password);
              setCopied(true);
            } catch {
              setCopied(false);
            }
          }}
        >
          {copied ? <Check aria-hidden="true" data-icon="inline-start" /> : <Copy aria-hidden="true" data-icon="inline-start" />}
          {copied ? "Copié" : "Copier le mot de passe"}
        </Button>
        <Button variant="ghost" onPress={onClose}>
          C&apos;est transmis
        </Button>
      </div>
    </section>
  );
}

function TechnicianRow({
  organizationId,
  technician,
  onPassword,
}: {
  organizationId: string;
  technician: TeamTechnician;
  onPassword: (shown: Shown) => void;
}) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [confirming, setConfirming] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const name = `${technician.first_name} ${technician.last_name}`;
  const canReset = technician.allowed_actions.includes("reset_password");
  const canRemove = technician.allowed_actions.includes("remove");

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">
            {name}
            {technician.role === "OWNER" ? <span className="text-muted-foreground"> · vous</span> : null}
          </p>
          <p className="break-all text-sm text-muted-foreground">{technician.email}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {technician.provisional_account ? <StatusPill tone="action">Première connexion à faire</StatusPill> : null}
          <StatusPill tone={technician.online ? "success" : "neutral"}>{technician.online ? "En ligne" : "Hors ligne"}</StatusPill>
          {technician.verification_status !== "ACCEPTED" ? (
            <StatusPill tone="danger">{STATUS[technician.verification_status] ?? "Dossier en cours"}</StatusPill>
          ) : null}
        </div>
      </div>
      {technician.active_missions > 0 ? (
        <p className="text-sm text-muted-foreground">
          {technician.active_missions} mission{technician.active_missions > 1 ? "s" : ""} en cours
        </p>
      ) : null}
      {canReset || canRemove ? (
        <div className="flex flex-wrap gap-3">
          {canReset ? (
            <Button
              variant="secondary"
              isDisabled={offline || pending}
              onPress={() =>
                startTransition(async () => {
                  setMessage(null);
                  const result = await resetTeamPassword(organizationId, technician.technician_profile_id);
                  if (!result.ok) {
                    setMessage(result.message);
                    return;
                  }
                  onPassword({ name: technician.first_name, email: technician.email, password: result.temporaryPassword });
                })
              }
            >
              Nouveau mot de passe provisoire
            </Button>
          ) : null}
          {canRemove && !confirming ? (
            <Button variant="ghost" isDisabled={offline || pending} onPress={() => setConfirming(true)}>
              Retirer de l&apos;équipe
            </Button>
          ) : null}
        </div>
      ) : null}
      {confirming ? (
        <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 p-4">
          <p>
            Retirer {name} ? Son compte n&apos;aura plus accès à l&apos;équipe ni à ses demandes. Ses missions passées restent
            dans l&apos;historique.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="destructive"
              isDisabled={offline || pending}
              isPending={pending}
              onPress={() =>
                startTransition(async () => {
                  setMessage(null);
                  const result = await removeTeamTechnician(organizationId, technician.technician_profile_id);
                  if (!result.ok) {
                    setMessage(result.message);
                    return;
                  }
                  toast({ title: `${name} ne fait plus partie de l'équipe` });
                  setConfirming(false);
                  router.refresh();
                })
              }
            >
              Retirer
            </Button>
            <Button variant="ghost" onPress={() => setConfirming(false)}>
              Annuler
            </Button>
          </div>
        </div>
      ) : null}
      <ActionNotes offline={offline} what="gérer l'équipe" message={message} />
    </li>
  );
}

export function TeamView({ organizationId, technicians }: { organizationId: string; technicians: TeamTechnician[] }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState<NewTeamTechnician>(EMPTY);
  const [message, setMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<Partial<Record<string, string>>>({});
  const [shown, setShown] = useState<Shown | null>(null);
  const set = (field: keyof NewTeamTechnician) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFields((current) => ({ ...current, [field]: undefined }));
  };
  const members = technicians.filter((technician) => technician.role === "MEMBER");

  return (
    <div className="flex flex-col gap-6">
      {shown ? <CredentialsNote shown={shown} onClose={() => setShown(null)} /> : null}

      <Panel id="team-title" title="Techniciens">
        {members.length === 0 ? (
          <p className="text-muted-foreground">
            Personne d&apos;autre pour l&apos;instant. Ajoutez vos techniciens ci-dessous : ils recevront les demandes de leur
            zone, et vous choisirez qui intervient.
          </p>
        ) : null}
        <ul className="divide-y divide-border border-y border-border">
          {technicians.map((technician) => (
            <TechnicianRow
              key={technician.technician_profile_id}
              organizationId={organizationId}
              technician={technician}
              onPassword={(next) => {
                setShown(next);
                window.scrollTo({ top: 0, behavior: "smooth" });
              }}
            />
          ))}
        </ul>
      </Panel>

      <Panel id="add-title" title="Ajouter un technicien">
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            setMessage(null);
            setFields({});
            startTransition(async () => {
              const result = await addTeamTechnician(organizationId, values);
              if (!result.ok) {
                setMessage(result.message);
                setFields(result.fields ?? {});
                return;
              }
              setShown({
                name: result.technician.first_name,
                email: result.technician.email,
                password: result.temporaryPassword,
              });
              setValues(EMPTY);
              window.scrollTo({ top: 0, behavior: "smooth" });
              router.refresh();
            });
          }}
        >
          <div className="grid gap-4 sm:grid-cols-2">
            <TextField
              label="Prénom"
              isRequired
              autoComplete="off"
              value={values.first_name}
              onChange={set("first_name")}
              errorMessage={fields.first_name}
            />
            <TextField
              label="Nom"
              isRequired
              autoComplete="off"
              value={values.last_name}
              onChange={set("last_name")}
              errorMessage={fields.last_name}
            />
          </div>
          <TextField
            label="Adresse e-mail"
            type="email"
            inputMode="email"
            isRequired
            autoComplete="off"
            value={values.email}
            onChange={set("email")}
            description="Elle sert d'identifiant ; une adresse ne peut servir qu'à un seul compte."
            errorMessage={fields.email}
          />
          <TextField
            label="Téléphone"
            type="tel"
            inputMode="tel"
            optional
            autoComplete="off"
            value={values.phone}
            onChange={set("phone")}
            errorMessage={fields.phone}
          />
          <ActionNotes offline={offline} what="ajouter un technicien" message={message} />
          <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start" isDisabled={offline || pending} isPending={pending}>
            <UserPlus aria-hidden="true" data-icon="inline-start" />
            {pending ? "Création du compte…" : "Créer son compte"}
          </Button>
        </form>
      </Panel>
    </div>
  );
}
