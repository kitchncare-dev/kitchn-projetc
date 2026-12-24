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
import { ArrowLeft, ArrowRight, LoaderCircle } from "lucide-react";

import { Button } from "@/components/ui/button";
import { ChoiceCard } from "@/components/ui/choice-card";
import { AddressField } from "@/components/ui/address-field";
import { FieldLegend, FieldSet, TextField } from "@/components/ui/field";

import { ConsentErrorContext } from "../_shared/consent-context";
import { siretInput } from "@/lib/siret";

import { type SignedInAccount } from "../_shared/account";
import { NewPasswordField } from "@/components/ui/new-password-field";
import { SignupSteps } from "../_shared/signup-steps";

import { signupTechnician, type SignupState } from "./actions";
import { DocumentsStep } from "./documents-step";
import {
  BIO_MAX_LENGTH,
  FIELD_MESSAGES,
  STEP_OF_FIELD,
  STRUCTURES,
  TECHNICIAN_STEPS,
  validators,
  type TechnicianField,
  type Structure,
  type TechnicianStep,
  type TechnicianValues,
} from "./fields";

const initialState: SignupState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  step: 1,
  accountCreated: false,
  email: "",
  documentTypes: [],
};

const emptyValues: TechnicianValues = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  password: "",
  legal_name: "",
  trade_name: "",
  siret: "",
  address_line1: "",
  address_line2: "",
  postal_code: "",
  city: "",
  bio: "",
};

type Errors = SignupState["fieldErrors"];

const fieldsOfStep = (step: TechnicianStep) =>
  (Object.keys(STEP_OF_FIELD) as TechnicianField[]).filter((field) => STEP_OF_FIELD[field] === step);

/** `account` : personne déjà connectée (/bienvenue) ; le formulaire commence à l'entreprise. */
export function TechnicianSignupForm({
  legalConsent,
  account,
}: {
  legalConsent: ReactNode;
  account?: SignedInAccount;
}) {
  const [state, formAction, pending] = useActionState(
    signupTechnician,
    account
      ? ({ ...initialState, step: 2, accountCreated: true, email: account.email } satisfies SignupState)
      : initialState,
  );
  const [step, setStep] = useState<TechnicianStep>(account ? 2 : 1);
  const [values, setValues] = useState<TechnicianValues>(
    account
      ? { ...emptyValues, first_name: account.first_name, last_name: account.last_name, email: account.email }
      : emptyValues,
  );
  const [errors, setErrors] = useState<Errors>({});
  const [structure, setStructure] = useState<Structure>("INDEPENDENT");
  const [seenState, setSeenState] = useState(state);
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const messageRef = useRef<HTMLDivElement>(null);
  const firstRender = useRef(true);

  // Nouvelle réponse du serveur : afficher ses erreurs et l'étape du premier champ en erreur.
  if (state !== seenState) {
    setSeenState(state);
    setErrors(state.fieldErrors);
    setStep(state.step);
  }

  // À chaque changement d'étape, le focus va au titre de l'étape (lecteurs d'écran, clavier).
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    const target = state.status === "error" && state.message ? messageRef.current : headingRef.current;
    target?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step, state]);

  if (state.status === "profile_created") {
    return <DocumentsStep email={state.email} documentTypes={state.documentTypes} />;
  }

  // Une erreur affichée est revérifiée à chaque frappe : elle disparaît dès que la saisie est correcte.
  const set = (field: keyof TechnicianValues) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      const message = validators[field](value);
      if (message) next[field] = message;
      else delete next[field];
      return next;
    });
  };

  const consentContext = {
    error: errors.accepted_legal_document_ids,
    onChange: (accepted: boolean) => {
      if (!accepted) return;
      setErrors((current) => {
        const next = { ...current };
        delete next.accepted_legal_document_ids;
        return next;
      });
    },
  };

  /** Vérifie les champs de l'étape ; affiche les erreurs et place le focus sur le premier champ à corriger. */
  function validateStep(target: TechnicianStep): boolean {
    const found: Errors = {};
    for (const field of fieldsOfStep(target)) {
      if (field === "accepted_legal_document_ids") {
        const consent = formRef.current?.querySelector<HTMLInputElement>('input[name="legal_consent"]');
        if (consent && !consent.checked) found[field] = FIELD_MESSAGES.accepted_legal_document_ids;
        continue;
      }
      if (state.accountCreated && STEP_OF_FIELD[field] === 1) continue;
      const message = validators[field](values[field]);
      if (message) found[field] = message;
    }
    setErrors((current) => {
      const next = { ...current };
      for (const field of fieldsOfStep(target)) delete next[field];
      return { ...next, ...found };
    });
    const first = Object.keys(found)[0];
    if (first) {
      const name = first === "accepted_legal_document_ids" ? "legal_consent" : first;
      formRef.current?.querySelector<HTMLElement>(`[name="${name}"]`)?.focus();
    }
    return first === undefined;
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step === 1) {
      if (validateStep(1)) setStep(2);
      return;
    }
    if (!validateStep(2)) return;
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  const locked = state.accountCreated;

  return (
    <ConsentErrorContext.Provider value={consentContext}>
      {/* Sans validation automatique du navigateur (l'étape masquée la bloquerait) :
          chaque étape est vérifiée à l'envoi, les refus de l'API s'affichent sous les champs. */}
      <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-8">
        <SignupSteps steps={TECHNICIAN_STEPS} current={step} headingRef={headingRef} />

        {state.status === "error" && state.message ? (
          <div
            ref={messageRef}
            tabIndex={-1}
            role="alert"
            className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive outline-none"
          >
            {state.message}
          </div>
        ) : null}

        {/* Étape 1 : le compte de la personne */}
        <FieldSet hidden={step !== 1} disabled={pending}>
          <FieldLegend className="sr-only">Vous</FieldLegend>
          {locked ? (
            <p className="text-sm text-muted-foreground">
              Votre compte est déjà créé avec l&apos;adresse {state.email}.
            </p>
          ) : null}
          <div className="grid gap-6 sm:grid-cols-2">
            <TextField
              label="Prénom"
              name="first_name"
              autoComplete="given-name"
              isRequired
              isReadOnly={locked}
              value={values.first_name}
              onChange={set("first_name")}
              errorMessage={errors.first_name}
            />
            <TextField
              label="Nom"
              name="last_name"
              autoComplete="family-name"
              isRequired
              isReadOnly={locked}
              value={values.last_name}
              onChange={set("last_name")}
              errorMessage={errors.last_name}
            />
          </div>
          <TextField
            label="Adresse e-mail"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            isRequired
            isReadOnly={locked}
            value={values.email}
            onChange={set("email")}
            errorMessage={errors.email}
          />
          <TextField
            label="Téléphone"
            name="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            optional
            isReadOnly={locked}
            value={values.phone}
            onChange={set("phone")}
            errorMessage={errors.phone}
          />
          <NewPasswordField
            name="password"
            isRequired
            isReadOnly={locked}
            value={values.password}
            onChange={set("password")}
            errorMessage={errors.password}
          />
        </FieldSet>

        {/* Étape 2 : l'entreprise (indépendant, société de réparation ou CHR) : organisation technicienne et dossier */}
        <FieldSet hidden={step !== 2} disabled={pending}>
          <FieldLegend className="sr-only">Votre entreprise</FieldLegend>
          <fieldset className="flex flex-col gap-3">
            <legend className="mb-2 font-medium">Vous êtes</legend>
            {STRUCTURES.map((option) => (
              <ChoiceCard
                key={option.value}
                name="structure"
                value={option.value}
                checked={structure === option.value}
                onChange={(value) => setStructure(value as Structure)}
              >
                <span className="block">{option.label}</span>
                <span className="block text-sm font-normal text-muted-foreground">{option.help}</span>
              </ChoiceCard>
            ))}
          </fieldset>
          <TextField
            label="SIRET"
            name="siret"
            inputMode="numeric"
            isRequired
            value={values.siret}
            onChange={(value) => set("siret")(siretInput(value))}
            errorMessage={errors.siret}
            description="14 chiffres, sur votre avis de situation INSEE ou votre extrait Kbis."
          />
          <TextField
            label="Raison sociale"
            name="legal_name"
            autoComplete="organization"
            isRequired
            value={values.legal_name}
            onChange={set("legal_name")}
            errorMessage={errors.legal_name}
            description={
              structure === "INDEPENDENT"
                ? "Pour une entreprise individuelle ou une micro-entreprise : vos prénom et nom."
                : "Celle qui figure sur le Kbis de la société ou de l'établissement."
            }
          />
          <TextField
            label="Nom commercial"
            name="trade_name"
            optional
            value={values.trade_name}
            onChange={set("trade_name")}
            errorMessage={errors.trade_name}
          />
          <AddressField
            label="Adresse"
            name="address_line1"
            isRequired
            value={values.address_line1}
            onChange={set("address_line1")}
            onPick={(suggestion) => {
              set("address_line1")(suggestion.address_line1);
              set("postal_code")(suggestion.postal_code);
              set("city")(suggestion.city);
            }}
            errorMessage={errors.address_line1}
          />
          <TextField
            label="Complément d'adresse"
            name="address_line2"
            autoComplete="address-line2"
            optional
            value={values.address_line2}
            onChange={set("address_line2")}
            errorMessage={errors.address_line2}
          />
          <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-4">
            <TextField
              label="Code postal"
              name="postal_code"
              inputMode="numeric"
              autoComplete="postal-code"
              isRequired
              value={values.postal_code}
              onChange={set("postal_code")}
              errorMessage={errors.postal_code}
            />
            <TextField
              label="Ville"
              name="city"
              autoComplete="address-level2"
              isRequired
              value={values.city}
              onChange={set("city")}
              errorMessage={errors.city}
            />
          </div>
          <TextField
            label="Présentation"
            name="bio"
            multiline
            optional
            maxLength={BIO_MAX_LENGTH}
            value={values.bio}
            onChange={set("bio")}
            errorMessage={errors.bio}
          />
          {locked ? null : legalConsent}
        </FieldSet>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-between">
          {step === 2 && !account ? (
            <Button
              type="button"
              variant="ghost"
              size="touch"
              isDisabled={pending}
              onPress={() => setStep(1)}
            >
              <ArrowLeft aria-hidden="true" data-icon="inline-start" />
              Retour
            </Button>
          ) : (
            <span aria-hidden="true" />
          )}
          {step === 1 ? (
            <Button type="submit" size="touch">
              Continuer
              <ArrowRight aria-hidden="true" data-icon="inline-end" />
            </Button>
          ) : (
            <Button type="submit" size="touch" isDisabled={pending}>
              {pending ? (
                <>
                  <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
                  Création en cours
                </>
              ) : locked ? (
                "Enregistrer mon entreprise"
              ) : (
                "Créer mon compte"
              )}
            </Button>
          )}
        </div>
      </form>
      {locked ? null : (
        <p className="mt-10 border-t border-border pt-6 text-muted-foreground">
          Déjà un compte ?{" "}
          <Link href="/connexion" className="inline-flex min-h-11 items-center font-medium text-primary underline underline-offset-4">
            Se connecter
          </Link>
        </p>
      )}
    </ConsentErrorContext.Provider>
  );
}
