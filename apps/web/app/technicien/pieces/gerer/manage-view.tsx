"use client";

import Image from "next/image";
import Link from "next/link";
import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";

import { ActionNotes } from "@/components/customer/action-notes";
import { LiveSearch } from "@/components/spare-parts/live-search";
import { PickupFields } from "@/components/spare-parts/pickup-fields";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ChoiceCard, choicePairClass } from "@/components/ui/choice-card";
import { TextField } from "@/components/ui/field";
import { EmptyState } from "@/components/ui/empty-state";
import { Notice } from "@/components/ui/notice";
import { Panel } from "@/components/ui/panel";
import { RowList } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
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
  type PickupPlace,
  type PickupValues,
  type SparePartCondition,
  type SparePartInput,
} from "@/lib/spare-parts/types";

// Gestion des pièces d'un service technique de CHR (F31), confirmée en ligne (ADR 0013) : une pièce proposée est
// aussitôt visible des autres, rien ne part en file. Un seul bouton cuivre : « Proposer la pièce ».

const euros = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

const blank = (defaults: PickupValues): SparePartInput => ({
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
  places,
  initial,
  submitLabel,
  primary,
  onDone,
  onCancel,
}: {
  organizationId: string;
  partId: string | null;
  places: PickupPlace[];
  initial: SparePartInput;
  submitLabel: string;
  primary: boolean;
  onDone: (values: SparePartInput) => void;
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
      onDone(values);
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
        <legend className="mb-2 text-sm font-semibold">État</legend>
        <div className={choicePairClass}>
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
      <PickupFields
        places={places}
        values={values}
        errors={fields}
        onChange={(next) => {
          setValues((current) => ({ ...current, ...next }));
          setFields((current) => ({
            ...current,
            ...Object.fromEntries(Object.keys(next).map((field) => [field, undefined])),
          }));
        }}
      />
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

function PartRow({
  organizationId,
  places,
  part,
}: {
  organizationId: string;
  places: PickupPlace[];
  part: OwnSparePart;
}) {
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
      <li className="bg-muted px-4 py-5">
        <PartForm
          organizationId={organizationId}
          partId={part.id}
          places={places}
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
    <li className="flex flex-col gap-3 px-4 py-4 sm:px-3">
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
            <p className="font-semibold">{part.name}</p>
            {part.price_cents !== null ? (
              <p className="font-heading text-lg font-bold tabular-nums">{euros.format(part.price_cents / 100)}</p>
            ) : null}
          </div>
          <p className="text-sm text-muted-foreground tabular-nums">
            {[
              CONDITION_LABEL[part.condition],
              part.brand,
              part.reference ? `Réf. ${part.reference}` : null,
              part.external_ref ? `Réf. interne ${part.external_ref}` : null,
              part.quantity > 0 ? `${part.quantity} en stock` : null,
              part.city,
            ]
              .filter(Boolean)
              .join(" · ")}
          </p>
          {part.quantity === 0 ? <Status tone="todo">Épuisée : elle n&apos;est plus visible</Status> : null}
          {!part.located ? <Status tone="todo">Adresse non localisée</Status> : null}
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
        <div className="flex flex-col gap-3 rounded-xl bg-muted p-4">
          <p className="font-semibold">Retirer « {part.name} » ? Elle ne sera plus visible. Pour la proposer de nouveau, il faudra la ressaisir.</p>
          {part.external_ref ? (
            <p className="text-sm text-muted-foreground">
              Pièce importée : vos imports et votre logiciel ne pourront plus la remettre en ligne. Pour une rupture de
              stock passagère, mettez plutôt sa quantité à 0.
            </p>
          ) : null}
          <div className="flex flex-wrap gap-3">
            <Button
              variant="danger"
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
        <div className="flex flex-wrap gap-x-1 gap-y-2">
          <Button variant="secondary" className="mr-2" isDisabled={offline || pending} onPress={() => setMode("edit")}>
            Modifier
          </Button>
          <Button variant="ghost" isDisabled={offline || pending} isPending={pending} onPress={() => fileInput.current?.click()}>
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
          <Button variant="destructive" isDisabled={offline || pending} onPress={() => setMode("withdraw")}>
            Retirer la pièce
          </Button>
        </div>
      )}
      <ActionNotes offline={offline} what="gérer vos pièces" message={message} />
    </li>
  );
}

const PAGE_SIZE = 20;
const BASE = "/technicien/pieces/gerer";

function pageHref(q: string, page: number) {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (page > 1) params.set("page", String(page));
  const search = params.toString();
  return search ? `${BASE}?${search}` : BASE;
}

export function ManageView({
  organizationId,
  parts,
  total,
  query,
  visible,
  places,
  defaults,
}: {
  organizationId: string;
  parts: OwnSparePart[];
  total: number;
  query: { q: string; page: number };
  visible: boolean;
  /** Lieux de retrait connus : un choix à partir de deux. */
  places: PickupPlace[];
  defaults: PickupValues;
}) {
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const router = useRouter();
  // Remis à zéro après chaque pièce proposée : nouvelle saisie, lieu et contact de la précédente
  const [formKey, setFormKey] = useState(0);
  const [kept, setKept] = useState<PickupValues | null>(null);

  const list = (
    <>
      {parts.length === 0 ? (
        <EmptyState
          title={query.q ? `Aucune pièce pour « ${query.q} »` : "Aucune pièce en ligne"}
          action={
            query.q ? (
              <Link href={BASE} className={buttonVariants({ variant: "outline" })}>
                Voir toutes mes pièces
              </Link>
            ) : undefined
          }
        >
          {query.q
            ? "Essayez un mot plus court, ou la référence seule."
            : "Proposez une pièce de votre stock, ou importez votre fichier : les techniciens qui la cherchent vous appellent."}
        </EmptyState>
      ) : (
        <>
          <p className="text-sm text-muted-foreground tabular-nums">
            {total} pièce{total > 1 ? "s" : ""}
          </p>
          <RowList>
            {parts.map((part) => (
              <PartRow key={part.id} organizationId={organizationId} places={places} part={part} />
            ))}
          </RowList>
        </>
      )}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between gap-2">
          {query.page > 1 ? (
            <Link href={pageHref(query.q, query.page - 1)} className={buttonVariants({ variant: "outline" })}>
              Précédente
            </Link>
          ) : (
            <span />
          )}
          <span className="text-sm text-muted-foreground tabular-nums">
            Page {query.page} sur {pages}
          </span>
          {query.page < pages ? (
            <Link href={pageHref(query.q, query.page + 1)} className={buttonVariants({ variant: "outline" })}>
              Suivante
            </Link>
          ) : (
            <span />
          )}
        </nav>
      ) : null}
    </>
  );

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_26rem] lg:gap-14">
      {!visible ? (
        <Notice role="status" className="lg:col-span-2">
          Vos pièces seront visibles des techniciens et des restaurateurs dès que votre dossier sera accepté. Vous pouvez
          les préparer dès maintenant.
        </Notice>
      ) : null}

      <Panel id="parts-title" title="Pièces proposées">
        {total > PAGE_SIZE || query.q ? (
          <LiveSearch q={query.q} label="Chercher dans mes pièces">
            {list}
          </LiveSearch>
        ) : (
          list
        )}
      </Panel>

      <Panel id="new-part-title" title="Proposer une pièce">
        <PartForm
          key={formKey}
          organizationId={organizationId}
          partId={null}
          places={places}
          initial={blank(kept ?? defaults)}
          submitLabel="Proposer la pièce"
          primary
          onDone={({ address_line1, postal_code, city, contact_name, contact_phone }) => {
            setKept({ address_line1, postal_code, city, contact_name, contact_phone });
            setFormKey((current) => current + 1);
            router.refresh();
          }}
        />
      </Panel>
    </div>
  );
}
