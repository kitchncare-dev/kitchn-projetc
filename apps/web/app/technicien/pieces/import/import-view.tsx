"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { ActionNotes } from "@/components/customer/action-notes";
import { AddressField } from "@/components/ui/address-field";
import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/components/ui/choice-card";
import { TextField } from "@/components/ui/field";
import { Panel } from "@/components/ui/panel";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import {
  createSyncToken,
  importSparePartsFile,
  revokeSyncToken,
  saveImportSettings,
} from "@/lib/spare-parts/import-actions";
import {
  CONDITION_LABEL,
  type SparePartCondition,
  type SparePartImportReport,
  type SparePartImportSettings,
  type SparePartIntegration,
} from "@/lib/spare-parts/types";

// Import et synchronisation des pièces (F31, R28), confirmés en ligne (ADR 0013). Un seul bouton cuivre : celui qui
// met les pièces du fichier en ligne, après l'aperçu.

const dateTime = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Paris" });
const plural = (count: number, one: string, many: string) => `${count} ${count > 1 ? many : one}`;

function SettingsForm({
  organizationId,
  initial,
  saved,
}: {
  organizationId: string;
  initial: SparePartImportSettings;
  saved: boolean;
}) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<Partial<Record<string, string>>>({});
  const set = (field: keyof SparePartImportSettings) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFields((current) => ({ ...current, [field]: undefined }));
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    setFields({});
    startTransition(async () => {
      const result = await saveImportSettings(organizationId, values);
      if (!result.ok) {
        setMessage(result.message);
        setFields(result.fields ?? {});
        return;
      }
      toast({ title: "Valeurs enregistrées" });
      router.refresh();
    });
  }

  return (
    <Panel
      id="import-defaults"
      title="Lieu de retrait et contact"
      description="Votre fichier ou votre logiciel ne les donne pas : ils sont repris pour chaque nouvelle pièce. Une pièce déjà en ligne garde les siens."
      action={saved ? null : <StatusPill tone="action">À renseigner</StatusPill>}
    >
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <AddressField
          label="Lieu de retrait"
          value={values.address_line1}
          onChange={set("address_line1")}
          onPick={(suggestion) => {
            setValues((current) => ({
              ...current,
              address_line1: suggestion.address_line1,
              postal_code: suggestion.postal_code,
              city: suggestion.city,
            }));
            setFields({});
          }}
          errorMessage={fields.address_line1}
          isRequired
        />
        <div className="grid grid-cols-[8rem_1fr] gap-4">
          <TextField
            label="Code postal"
            isRequired
            inputMode="numeric"
            maxLength={5}
            value={values.postal_code}
            onChange={set("postal_code")}
            errorMessage={fields.postal_code}
          />
          <TextField label="Ville" isRequired maxLength={100} value={values.city} onChange={set("city")} errorMessage={fields.city} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            label="Personne à appeler"
            isRequired
            maxLength={100}
            value={values.contact_name}
            onChange={set("contact_name")}
            errorMessage={fields.contact_name}
          />
          <TextField
            label="Téléphone"
            isRequired
            type="tel"
            inputMode="tel"
            maxLength={30}
            value={values.contact_phone}
            onChange={set("contact_phone")}
            errorMessage={fields.contact_phone}
          />
        </div>
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 font-medium">État si le fichier ne le précise pas</legend>
          <div className="grid grid-cols-2 gap-3">
            {(Object.keys(CONDITION_LABEL) as SparePartCondition[]).map((condition) => (
              <ChoiceCard
                key={condition}
                name="default-condition"
                value={condition}
                checked={values.default_condition === condition}
                onChange={(value) => set("default_condition")(value)}
              >
                {CONDITION_LABEL[condition]}
              </ChoiceCard>
            ))}
          </div>
        </fieldset>
        <div>
          <Button type="submit" variant="outline" size="touch" isDisabled={offline || pending} isPending={pending}>
            Enregistrer
          </Button>
        </div>
        <ActionNotes offline={offline} what="enregistrer ces valeurs" message={message} />
      </form>
    </Panel>
  );
}

const ACTION_LABEL = { create: "Nouvelle", update: "Mise à jour", ignore: "Retirée, laissée telle quelle" } as const;

function ReportView({ report }: { report: SparePartImportReport }) {
  // Aperçu : ce qui sera fait ; après l'import : ce qui a été fait
  const preview = report.dry_run;
  const summary = [
    report.created
      ? plural(report.created, preview ? "pièce à créer" : "pièce créée", preview ? "pièces à créer" : "pièces créées")
      : null,
    report.updated
      ? plural(
          report.updated,
          preview ? "pièce à mettre à jour" : "pièce mise à jour",
          preview ? "pièces à mettre à jour" : "pièces mises à jour",
        )
      : null,
    report.unchanged ? plural(report.unchanged, "pièce inchangée", "pièces inchangées") : null,
    report.ignored ? plural(report.ignored, "pièce retirée ignorée", "pièces retirées ignorées") : null,
    report.rejected ? plural(report.rejected, "ligne refusée", "lignes refusées") : null,
  ].filter(Boolean);
  return (
    <div className="flex flex-col gap-4">
      <p role="status" className="font-medium">
        {summary.length > 0 ? summary.join(" · ") : "Aucune pièce dans ce fichier."}
      </p>
      {report.errors.length > 0 ? (
        <section aria-labelledby="import-errors" className="flex flex-col gap-2">
          <h3 id="import-errors" className="font-semibold">
            Lignes à corriger
          </h3>
          <ul className="divide-y border-y">
            {report.errors.map((error, index) => (
              <li key={`${error.line}-${index}`} className="flex gap-3 py-2 text-sm">
                <span className="w-16 shrink-0 text-muted-foreground tabular-nums">Ligne {error.line}</span>
                <span className="min-w-0">
                  {error.external_ref ? <span className="font-medium">{error.external_ref} : </span> : null}
                  {error.message}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-sm text-muted-foreground">
            Les autres lignes peuvent être importées ; corrigez celles-ci dans votre fichier puis importez-le de nouveau.
          </p>
        </section>
      ) : null}
      {report.changes.length > 0 ? (
        <section aria-labelledby="import-changes" className="flex flex-col gap-2">
          <h3 id="import-changes" className="font-semibold">
            Détail
          </h3>
          <ul className="max-h-80 divide-y overflow-y-auto border-y">
            {report.changes.map((change) => (
              <li key={change.line} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2 text-sm">
                <span className="min-w-0">
                  <span className="font-medium">{change.name}</span>
                  <span className="text-muted-foreground"> · {change.external_ref}</span>
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {ACTION_LABEL[change.action]}
                  {change.action !== "ignore" ? ` · ${change.quantity === 0 ? "épuisée" : `${change.quantity} en stock`}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function FileImport({ organizationId, ready }: { organizationId: string; ready: boolean }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [report, setReport] = useState<SparePartImportReport | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  function send(chosen: File, dryRun: boolean) {
    setMessage(null);
    startTransition(async () => {
      const data = new FormData();
      data.set("file", chosen);
      const result = await importSparePartsFile(organizationId, data, dryRun);
      if (!result.ok) {
        setMessage(result.message);
        if (dryRun) setReport(null);
        return;
      }
      setReport(result.value);
      if (!dryRun) {
        const done = result.value;
        toast({
          title: "Import terminé",
          description: [
            done.created ? plural(done.created, "pièce créée", "pièces créées") : null,
            done.updated ? plural(done.updated, "pièce mise à jour", "pièces mises à jour") : null,
          ]
            .filter(Boolean)
            .join(", "),
        });
        router.refresh();
      }
    });
  }

  const toApply = report && report.dry_run ? report.created + report.updated : 0;

  return (
    <Panel
      id="import-file"
      title="Importer un fichier"
      description="Un fichier CSV, tel que l'enregistre Excel ou votre logiciel de stock. Partez du modèle : une ligne par pièce, la référence interne et la quantité sont obligatoires."
    >
      <div className="flex flex-col gap-4">
        <ul className="flex list-disc flex-col gap-1 pl-5 text-sm text-muted-foreground">
          <li>Une pièce dont la référence interne est déjà en ligne ne reçoit que sa quantité et son prix.</li>
          <li>Aucune pièce n&apos;est retirée : une quantité de 0 la rend invisible jusqu&apos;à son retour en stock.</li>
          <li>Les pièces saisies à la main ne sont jamais modifiées.</li>
          <li>Un classeur Excel s&apos;enregistre en CSV par « Fichier », « Enregistrer sous », « CSV ».</li>
        </ul>
        <a
          href="/modeles/pieces-detachees.csv"
          download
          className="self-start font-medium text-primary underline underline-offset-4"
        >
          Télécharger le modèle
        </a>
        {!ready ? (
          <p className="text-muted-foreground">Enregistrez d&apos;abord le lieu de retrait et le contact ci-dessus.</p>
        ) : (
          <>
            {/* Champ natif masqué : son bouton serait en anglais selon le navigateur. */}
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const chosen = event.target.files?.[0];
                event.target.value = "";
                if (!chosen) return;
                setFile(chosen);
                setReport(null);
                if (/\.xlsx?$/i.test(chosen.name)) {
                  setMessage("Fichier Excel : enregistrez-le au format CSV, puis choisissez-le de nouveau.");
                  return;
                }
                send(chosen, true);
              }}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button variant="secondary" isDisabled={offline || pending} onPress={() => input.current?.click()}>
                {file ? "Choisir un autre fichier" : "Choisir un fichier CSV"}
              </Button>
              {file ? <span className="min-w-0 break-all text-sm text-muted-foreground">{file.name}</span> : null}
            </div>
            {pending && !report ? (
              <p role="status" className="text-muted-foreground">
                Lecture du fichier…
              </p>
            ) : null}
            {report ? <ReportView report={report} /> : null}
            {report?.dry_run && file ? (
              toApply > 0 ? (
                <div>
                  <Button size="touch" isDisabled={offline || pending} isPending={pending} onPress={() => send(file, false)}>
                    {toApply > 1 ? `Importer ${toApply} pièces` : "Importer la pièce"}
                  </Button>
                </div>
              ) : (
                <p className="text-muted-foreground">Rien à importer : vos pièces sont déjà à jour.</p>
              )
            ) : null}
            {report && !report.dry_run ? (
              <Link href="/technicien/pieces/gerer" className="self-start font-medium text-primary underline underline-offset-4">
                Voir mes pièces
              </Link>
            ) : null}
          </>
        )}
        <ActionNotes offline={offline} what="importer vos pièces" message={message} />
      </div>
    </Panel>
  );
}

const EXAMPLE = `{
  "items": [
    {
      "external_ref": "TH-001",
      "name": "Thermostat de four",
      "quantity": 2,
      "price_cents": 4550,
      "condition": "NEW"
    }
  ]
}`;

function SyncToken({
  organizationId,
  token,
  ready,
  endpoint,
  maxItems,
}: {
  organizationId: string;
  token: SparePartIntegration["token"];
  ready: boolean;
  endpoint: string;
  maxItems: number;
}) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [created, setCreated] = useState<string | null>(null);
  // Confirmation en ligne avant de couper l'envoi en cours : révoquer, ou remplacer un jeton existant
  const [confirm, setConfirm] = useState<"revoke" | "replace" | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  function create() {
    setMessage(null);
    startTransition(async () => {
      const result = await createSyncToken(organizationId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setCreated(result.value.token);
      setConfirm(null);
      router.refresh();
    });
  }

  function revoke() {
    setMessage(null);
    startTransition(async () => {
      const result = await revokeSyncToken(organizationId);
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      setCreated(null);
      setConfirm(null);
      toast({ title: "Jeton révoqué", description: "Votre logiciel ne peut plus envoyer de pièces." });
      router.refresh();
    });
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: "Copié" });
    } catch {
      setMessage("Copie impossible : sélectionnez le texte et copiez-le.");
    }
  }

  return (
    <Panel
      id="import-sync"
      title="Synchroniser votre logiciel de stock"
      description="Votre logiciel, ou un outil d'automatisation comme Zapier ou Make, nous envoie vos pièces avec un jeton. Mêmes règles que l'import d'un fichier."
    >
      <div className="flex flex-col gap-4">
        {created ? (
          <div className="flex flex-col gap-3 rounded-xl border border-primary/40 p-4">
            <p className="font-medium">Copiez ce jeton maintenant : il ne sera plus jamais affiché.</p>
            <TextField label="Jeton de synchronisation" value={created} isReadOnly inputClassName="font-mono" />
            <p className="text-sm text-muted-foreground">
              Gardez-le secret : il permet de modifier vos pièces. En cas de doute, révoquez-le et créez-en un autre.
            </p>
            <div>
              <Button variant="outline" onPress={() => void copy(created)}>
                Copier le jeton
              </Button>
            </div>
          </div>
        ) : null}
        {token ? (
          <p className="tabular-nums">
            Jeton se terminant par <span className="font-mono font-medium">{token.hint}</span>, créé le{" "}
            {dateTime.format(new Date(token.created_at))}.{" "}
            {token.last_used_at ? `Dernier envoi le ${dateTime.format(new Date(token.last_used_at))}.` : "Pas encore utilisé."}
          </p>
        ) : !created ? (
          <p className="text-muted-foreground">Aucun jeton : votre logiciel ne peut pas encore envoyer de pièces.</p>
        ) : null}
        {!ready ? (
          <p className="text-muted-foreground">Enregistrez d&apos;abord le lieu de retrait et le contact ci-dessus.</p>
        ) : confirm ? (
          <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 p-4">
            <p>
              {confirm === "revoke"
                ? "Révoquer le jeton ? Votre logiciel ne pourra plus envoyer de pièces ; vos pièces restent en ligne."
                : "Remplacer le jeton ? L'actuel cesse aussitôt de fonctionner : il faudra donner le nouveau à votre logiciel."}
            </p>
            <div className="flex flex-wrap gap-3">
              <Button
                variant="destructive"
                isDisabled={offline || pending}
                isPending={pending}
                onPress={confirm === "revoke" ? revoke : create}
              >
                {confirm === "revoke" ? "Révoquer" : "Remplacer"}
              </Button>
              <Button variant="ghost" onPress={() => setConfirm(null)}>
                Annuler
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-3">
            <Button
              variant="outline"
              isDisabled={offline || pending}
              isPending={pending}
              onPress={token ? () => setConfirm("replace") : create}
            >
              {token ? "Remplacer le jeton" : "Créer un jeton"}
            </Button>
            {token ? (
              <Button variant="ghost" className="text-destructive" isDisabled={offline || pending} onPress={() => setConfirm("revoke")}>
                Révoquer
              </Button>
            ) : null}
          </div>
        )}
        <section aria-labelledby="sync-howto" className="flex flex-col gap-2 border-t pt-4">
          <h3 id="sync-howto" className="font-semibold">
            Pour la personne qui branche votre logiciel
          </h3>
          <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[9rem_1fr]">
            <dt className="text-muted-foreground">Adresse</dt>
            <dd className="flex min-w-0 flex-wrap items-center gap-2">
              <span className="font-mono break-all">POST {endpoint}</span>
              <Button variant="ghost" size="sm" onPress={() => void copy(endpoint)}>
                Copier
              </Button>
            </dd>
            <dt className="text-muted-foreground">En-tête</dt>
            <dd className="font-mono break-all">Authorization: Bearer &lt;jeton&gt;</dd>
            <dt className="text-muted-foreground">Limites</dt>
            <dd>
              {maxItems} pièces et 100 Ko par envoi, 30 envois par minute : envoyez un gros stock par lots.
            </dd>
          </dl>
          <pre className="overflow-x-auto rounded-md bg-muted p-3 text-sm">
            <code>{EXAMPLE}</code>
          </pre>
          <p className="text-sm text-muted-foreground">
            La réponse indique les pièces créées et mises à jour, et chaque pièce refusée avec la raison. Le prix est en
            centimes ; « condition » vaut NEW (neuve) ou USED (occasion).
          </p>
        </section>
        <ActionNotes offline={offline} what="gérer le jeton" message={message} />
      </div>
    </Panel>
  );
}

export function ImportView({
  organizationId,
  integration,
  defaults,
  endpoint,
}: {
  organizationId: string;
  integration: SparePartIntegration;
  defaults: SparePartImportSettings;
  endpoint: string;
}) {
  const ready = integration.settings !== null;
  return (
    <div className="flex flex-col gap-6">
      <SettingsForm organizationId={organizationId} initial={defaults} saved={ready} />
      <FileImport organizationId={organizationId} ready={ready} />
      <SyncToken
        organizationId={organizationId}
        token={integration.token}
        ready={ready}
        endpoint={endpoint}
        maxItems={integration.max_items_per_call}
      />
    </div>
  );
}
