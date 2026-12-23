"use client";

import Image from "next/image";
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
import { compressPhoto } from "@/lib/photo-compression";
import {
  removeSparePartPhoto,
  saveSparePart,
  setSparePartPhoto,
  withdrawSparePart,
} from "@/lib/spare-parts/actions";
import {
  CONDITION_LABEL,
  centsToInput,
  type OwnSparePart,
  type SparePartCondition,
  type SparePartInput,
} from "@/lib/spare-parts/types";

// Gestion des pièces d'un service technique de CHR (F31), confirmée en ligne (ADR 0013) : une pièce proposée est
// aussitôt visible des autres, rien ne part en file. Un seul bouton cuivre : « Proposer la pièce ».

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

type Defaults = Pick<SparePartInput, "contact_name" | "contact_phone" | "address_line1" | "postal_code" | "city">;

const blank = (defaults: Defaults): SparePartInput => ({
  name: "",
  reference: "",
  brand: "",
  condition: "NEW",
  quantity: "1",
  price: "",
  description: "",
  ...defaults,
});

const fromPart = (part: OwnSparePart): SparePartInput => ({
  name: part.name,
  reference: part.reference ?? "",
  brand: part.brand ?? "",
  condition: part.condition,
  quantity: String(part.quantity),
  price: centsToInput(part.price_cents),
  description: part.description ?? "",
  address_line1: part.address_line1,
  postal_code: part.postal_code,
  city: part.city,
  contact_name: part.contact_name,
  contact_phone: part.contact_phone,
});

function PartForm({
  organizationId,
  partId,
  initial,
  submitLabel,
  primary,
  onDone,
  onCancel,
}: {
  organizationId: string;
  partId: string | null;
  initial: SparePartInput;
  submitLabel: string;
  primary: boolean;
  onDone: () => void;
  onCancel?: () => void;
}) {
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [values, setValues] = useState(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [fields, setFields] = useState<Partial<Record<string, string>>>({});
  // Une clé par saisie : un double envoi ne crée pas deux pièces
  const key = useRef<string>(crypto.randomUUID());
  const set = (field: keyof SparePartInput) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setFields((current) => ({ ...current, [field]: undefined }));
  };

  function submit(event: FormEvent) {
    event.preventDefault();
    setMessage(null);
    setFields({});
    startTransition(async () => {
      const result = await saveSparePart(organizationId, partId, values, key.current);
      if (!result.ok) {
        // Saisie refusée : la suivante, corrigée, est un autre envoi (nouvelle clé). Service indisponible : même clé,
        // pour qu'un nouvel essai ne crée pas la pièce deux fois.
        if (result.kind === "rejected") key.current = crypto.randomUUID();
        setMessage(result.message);
        setFields(result.fields ?? {});
        return;
      }
      key.current = crypto.randomUUID();
      toast({ title: partId ? "Pièce modifiée" : "Pièce proposée" });
      onDone();
    });
  }

  return (
    <form noValidate onSubmit={submit} className="flex flex-col gap-4">
      <TextField
        label="Nom de la pièce"
        isRequired
        maxLength={200}
        value={values.name}
        onChange={set("name")}
        errorMessage={fields.name}
        placeholder="Thermostat de four, joint de porte…"
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Marque" optional maxLength={100} value={values.brand} onChange={set("brand")} errorMessage={fields.brand} />
        <TextField
          label="Référence"
          optional
          maxLength={100}
          value={values.reference}
          onChange={set("reference")}
          errorMessage={fields.reference}
        />
      </div>
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-medium">État</legend>
        <div className="grid grid-cols-2 gap-3">
          {(Object.keys(CONDITION_LABEL) as SparePartCondition[]).map((condition) => (
            <ChoiceCard
              key={condition}
              name={`condition-${partId ?? "new"}`}
              value={condition}
              checked={values.condition === condition}
              onChange={(value) => set("condition")(value)}
            >
              {CONDITION_LABEL[condition]}
            </ChoiceCard>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-2 gap-4">
        <TextField
          label="Quantité"
          isRequired
          inputMode="numeric"
          maxLength={6}
          value={values.quantity}
          onChange={set("quantity")}
          errorMessage={fields.quantity}
        />
        <TextField
          label="Prix indicatif (€)"
          optional
          inputMode="decimal"
          maxLength={12}
          value={values.price}
          onChange={set("price")}
          errorMessage={fields.price ?? fields.price_cents}
        />
      </div>
      <TextField
        label="Description"
        optional
        multiline
        maxLength={2000}
        value={values.description}
        onChange={set("description")}
        errorMessage={fields.description}
        description="État, compatibilité, conditions de retrait."
      />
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
        description="Seule la ville est montrée dans la recherche ; l'adresse l'est avec les coordonnées."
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
      <div className="flex flex-wrap gap-3">
        <Button
          type="submit"
          variant={primary ? "default" : "outline"}
          size="touch"
          isDisabled={offline || pending}
          isPending={pending}
        >
          {submitLabel}
        </Button>
        {onCancel ? (
          <Button variant="ghost" size="touch" onPress={onCancel}>
            Annuler
          </Button>
        ) : null}
      </div>
      <ActionNotes offline={offline} what="proposer une pièce" message={message} />
    </form>
  );
}

function PartRow({ organizationId, part }: { organizationId: string; part: OwnSparePart }) {
  const router = useRouter();
  const offline = useIsOffline();
  const [pending, startTransition] = useTransition();
  const [mode, setMode] = useState<"view" | "edit" | "withdraw">("view");
  const [message, setMessage] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const fileInput = useRef<HTMLInputElement>(null);

  function act(action: () => Promise<{ ok: true } | { ok: false; message: string }>, success: string, after?: () => void) {
    setMessage(null);
    startTransition(async () => {
      const result = await action();
      if (!result.ok) {
        setMessage(result.message);
        return;
      }
      toast({ title: success });
      after?.();
      router.refresh();
    });
  }

  if (mode === "edit")
    return (
      <li className="py-4">
        <PartForm
          organizationId={organizationId}
          partId={part.id}
          initial={fromPart(part)}
          submitLabel="Enregistrer"
          primary={false}
          onDone={() => {
            setMode("view");
            router.refresh();
          }}
          onCancel={() => setMode("view")}
        />
      </li>
    );

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex gap-4">
        {part.has_photo ? (
          <Image
            src={`/bff/pieces/${part.id}/photo?v=${version}`}
            alt={`Photo : ${part.name}`}
            width={80}
            height={80}
            unoptimized
            className="size-20 shrink-0 rounded-xl bg-muted object-cover"
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
            <p className="font-medium">{part.name}</p>
            {part.price_cents !== null ? (
              <p className="font-medium tabular-nums">{euros.format(part.price_cents / 100)}</p>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            {[
              part.brand,
              part.reference ? `Réf. ${part.reference}` : null,
              part.external_ref ? `Réf. interne ${part.external_ref}` : null,
              part.quantity > 0 ? `${part.quantity} en stock` : null,
              part.city,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          <div className="mt-1 flex flex-wrap gap-2">
            <StatusPill>{CONDITION_LABEL[part.condition]}</StatusPill>
            {part.quantity === 0 ? <StatusPill tone="action">Épuisée, non visible</StatusPill> : null}
            {!part.located ? <StatusPill tone="action">Adresse non localisée</StatusPill> : null}
          </div>
        </div>
      </div>
      {/* Champ natif masqué : son bouton serait en anglais selon le navigateur. */}
      <input
        ref={fileInput}
        type="file"
        accept="image/*"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          act(
            async () => {
              const data = new FormData();
              data.set("file", await compressPhoto(file));
              return setSparePartPhoto(organizationId, part.id, data);
            },
            part.has_photo ? "Photo remplacée" : "Photo ajoutée",
            () => setVersion((current) => current + 1),
          );
        }}
      />
      {mode === "withdraw" ? (
        <div className="flex flex-col gap-3 rounded-xl border border-destructive/40 p-4">
          <p>Retirer « {part.name} » ? Elle ne sera plus visible. Pour la proposer de nouveau, il faudra la ressaisir.</p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="destructive"
              isDisabled={offline || pending}
              isPending={pending}
              onPress={() => act(() => withdrawSparePart(organizationId, part.id), "Pièce retirée")}
            >
              Retirer
            </Button>
            <Button variant="ghost" onPress={() => setMode("view")}>
              Annuler
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-3">
          <Button variant="outline" isDisabled={offline || pending} onPress={() => setMode("edit")}>
            Modifier
          </Button>
          <Button variant="secondary" isDisabled={offline || pending} isPending={pending} onPress={() => fileInput.current?.click()}>
            {part.has_photo ? "Remplacer la photo" : "Ajouter une photo"}
          </Button>
          {part.allowed_actions.includes("remove_photo") ? (
            <Button
              variant="ghost"
              isDisabled={offline || pending}
              onPress={() => act(() => removeSparePartPhoto(organizationId, part.id), "Photo retirée")}
            >
              Retirer la photo
            </Button>
          ) : null}
          <Button variant="ghost" className="text-destructive" isDisabled={offline || pending} onPress={() => setMode("withdraw")}>
            Retirer la pièce
          </Button>
        </div>
      )}
      <ActionNotes offline={offline} what="gérer vos pièces" message={message} />
    </li>
  );
}

export function ManageView({
  organizationId,
  parts,
  visible,
  defaults,
}: {
  organizationId: string;
  parts: OwnSparePart[];
  visible: boolean;
  defaults: Defaults;
}) {
  const router = useRouter();
  // Remis à zéro après chaque pièce proposée (nouvelle saisie, coordonnées gardées)
  const [formKey, setFormKey] = useState(0);

  return (
    <div className="flex flex-col gap-6">
      {!visible ? (
        <p role="status" className="rounded-xl border border-primary/40 p-4">
          Vos pièces seront visibles des techniciens et des restaurateurs dès que votre dossier sera accepté. Vous pouvez
          les préparer dès maintenant.
        </p>
      ) : null}

      <Panel id="parts-title" title="Pièces proposées">
        {parts.length === 0 ? (
          <p className="text-muted-foreground">
            Aucune pièce pour l&apos;instant. Proposez ci-dessous une pièce de votre stock : les techniciens qui la cherchent
            vous appelleront.
          </p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {parts.map((part) => (
              <PartRow key={part.id} organizationId={organizationId} part={part} />
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="new-part-title" title="Proposer une pièce">
        <PartForm
          key={formKey}
          organizationId={organizationId}
          partId={null}
          initial={blank(defaults)}
          submitLabel="Proposer la pièce"
          primary
          onDone={() => {
            setFormKey((current) => current + 1);
            router.refresh();
          }}
        />
      </Panel>
    </div>
  );
}
