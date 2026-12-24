"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, UserPlus } from "lucide-react";

import { ActionNotes } from "@/components/customer/action-notes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Confirm } from "@/components/ui/confirm";
import { TextField } from "@/components/ui/field";
import { PageBody } from "@/components/ui/fronton";
import { Panel } from "@/components/ui/panel";
import { Plate } from "@/components/ui/plate";
import { RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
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
      className="flex flex-col gap-4 rounded-xl bg-success-soft p-4 sm:p-5"
    >
      <div className="flex max-w-prose flex-col gap-1">
        <h2 id="credentials-title" className="text-lg font-bold">
          Identifiants de {shown.name}
        </h2>
        <p className="text-sm">
          Transmettez-les maintenant : ce mot de passe provisoire ne sera plus affiché. À sa première connexion, {shown.name} en
          choisira un autre.
        </p>
      </div>
      <Plate
        columns={1}
        items={[
          { label: "Adresse e-mail", value: <span className="break-all">{shown.email}</span> },
          { label: "Mot de passe provisoire", value: <span className="font-mono text-lg">{shown.password}</span> },
        ]}
      />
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
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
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
    <li className="flex flex-col gap-4 py-4">
      <div className="flex items-start gap-3">
        <Avatar firstName={technician.first_name} lastName={technician.last_name} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <RowTitle>
            {name}
            {technician.role === "OWNER" ? <span className="font-normal text-muted-foreground"> · vous</span> : null}
          </RowTitle>
          <RowMeta className="break-all">{technician.email}</RowMeta>
          <span className="flex flex-wrap gap-x-4 gap-y-1">
            <Status tone={technician.online ? "done" : "off"}>{technician.online ? "En ligne" : "Hors ligne"}</Status>
            {technician.provisional_account ? <Status tone="wait">Première connexion à faire</Status> : null}
            {technician.verification_status !== "ACCEPTED" ? (
              <Status tone="problem">{STATUS[technician.verification_status] ?? "Dossier en cours"}</Status>
            ) : null}
          </span>
          {technician.active_missions > 0 ? (
            <RowMeta>
              {technician.active_missions} mission{technician.active_missions > 1 ? "s" : ""} en cours
            </RowMeta>
          ) : null}
        </div>
      </div>
      {(canReset || canRemove) && !confirming ? (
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
          {canRemove ? (
            <Button variant="destructive" isDisabled={offline || pending} onPress={() => setConfirming(true)}>
              Retirer de l&apos;équipe
            </Button>
          ) : null}
        </div>
      ) : null}
      {confirming ? (
        <Confirm
          title={`Retirer ${name} ?`}
          actions={
            <>
              <Button
                variant="danger"
                size="touch"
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
              <Button variant="outline" size="touch" onPress={() => setConfirming(false)}>
                Annuler
              </Button>
            </>
          }
        >
          Son compte n&apos;aura plus accès à l&apos;équipe ni à ses demandes. Ses missions passées restent dans
          l&apos;historique.
        </Confirm>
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
    <PageBody
      aside={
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
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-1">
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
            <Button type="submit" size="touch" className="w-full sm:w-auto sm:self-start lg:w-full" isDisabled={offline || pending} isPending={pending}>
              <UserPlus aria-hidden="true" />
              {pending ? "Création du compte…" : "Créer son compte"}
            </Button>
          </form>
        </Panel>
      }
    >
      {shown ? <CredentialsNote shown={shown} onClose={() => setShown(null)} /> : null}
      <Panel id="team-title" title="Techniciens">
        {members.length === 0 ? (
          <p className="max-w-prose text-muted-foreground">
            Personne d&apos;autre pour l&apos;instant. Ajoutez vos techniciens : ils recevront les demandes de leur zone, et vous
            choisirez qui intervient.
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
    </PageBody>
  );
}
