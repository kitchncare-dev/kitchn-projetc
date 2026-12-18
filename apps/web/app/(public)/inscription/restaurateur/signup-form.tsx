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
import { ArrowLeft, ArrowRight, LoaderCircle, MailCheck } from "lucide-react";

import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { SelectField } from "@/components/customer/select-field";
import { AddressField } from "@/components/ui/address-field";
import { FieldLegend, FieldSet, TextField } from "@/components/ui/field";
import {
  ACCESS_INSTRUCTIONS_HELP,
  ESTABLISHMENT_KIND_OPTIONS,
  isEstablishmentKind,
} from "@/lib/customer/establishment-kinds";
import { cn } from "@/lib/utils";

import { siretInput, type SignedInAccount } from "../_shared/account";
import { ConsentErrorContext } from "../_shared/consent-context";
import { NewPasswordField } from "@/components/ui/new-password-field";
import { isPasswordValid } from "@/lib/auth/password";

import { signupCustomer, type SignupState } from "./actions";
import {
  FIELD_MESSAGES,
  STEP_OF_FIELD,
  type SignupField,
  type SignupStep,
} from "./fields";

const initialState: SignupState = {
  status: "idle",
  message: "",
  fieldErrors: {},
  step: 1,
  accountCreated: false,
  organizationId: null,
  email: "",
};

const STEPS: { step: SignupStep; title: string }[] = [
  { step: 1, title: "Vous" },
  { step: 2, title: "Votre entreprise" },
  { step: 3, title: "Votre établissement" },
];

type Values = Record<Exclude<SignupField, "accepted_legal_document_ids">, string>;

const emptyValues: Values = {
  first_name: "",
  last_name: "",
  email: "",
  phone: "",
  password: "",
  legal_name: "",
  trade_name: "",
  siret: "",
  establishment_name: "",
  establishment_kind: "",
  address_line1: "",
  address_line2: "",
  postal_code: "",
  city: "",
  access_instructions: "",
};

// Contrôles de forme, pour guider la saisie ; l'API reste seule juge et ses refus sont affichés champ par champ.
const required =
  (message: string, max = 200) =>
  (value: string) =>
    value.trim() === "" || value.trim().length > max ? message : null;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[0-9 .-]{6,30}$/;

const validators: Record<keyof Values, (value: string) => string | null> = {
  first_name: required(FIELD_MESSAGES.first_name, 100),
  last_name: required(FIELD_MESSAGES.last_name, 100),
  email: (v) => (EMAIL.test(v.trim()) && v.trim().length <= 254 ? null : FIELD_MESSAGES.email),
  phone: (v) => (v.trim() === "" || PHONE.test(v.trim()) ? null : FIELD_MESSAGES.phone),
  password: (v) => (isPasswordValid(v) ? null : FIELD_MESSAGES.password),
  legal_name: required(FIELD_MESSAGES.legal_name),
  trade_name: (v) => (v.trim().length <= 200 ? null : FIELD_MESSAGES.trade_name),
  siret: (v) => {
    const digits = v.replace(/\s+/g, "");
    return digits === "" || /^[0-9]{14}$/.test(digits) ? null : FIELD_MESSAGES.siret;
  },
  establishment_name: required(FIELD_MESSAGES.establishment_name),
  establishment_kind: (v) => (isEstablishmentKind(v) ? null : FIELD_MESSAGES.establishment_kind),
  address_line1: required(FIELD_MESSAGES.address_line1),
  address_line2: (v) => (v.trim().length <= 200 ? null : FIELD_MESSAGES.address_line2),
  postal_code: (v) => (/^[0-9]{5}$/.test(v.replace(/\s+/g, "")) ? null : FIELD_MESSAGES.postal_code),
  city: required(FIELD_MESSAGES.city, 100),
  access_instructions: (v) => (v.trim().length <= 1000 ? null : FIELD_MESSAGES.access_instructions),
};

type Errors = SignupState["fieldErrors"];

const fieldsOfStep = (step: SignupStep) =>
  (Object.keys(STEP_OF_FIELD) as SignupField[]).filter((field) => STEP_OF_FIELD[field] === step);

/** `account` : personne déjà connectée (/bienvenue) ; le formulaire commence à l'entreprise. */
export function CustomerSignupForm({
  legalConsent,
  account,
}: {
  legalConsent: ReactNode;
  account?: SignedInAccount;
}) {
  const [state, formAction, pending] = useActionState(
    signupCustomer,
    account
      ? ({ ...initialState, step: 2, accountCreated: true, email: account.email } satisfies SignupState)
      : initialState,
  );
  const firstStep: SignupStep = account ? 2 : 1;
  const [step, setStep] = useState<SignupStep>(firstStep);
  const [values, setValues] = useState<Values>(
    account
      ? { ...emptyValues, first_name: account.first_name, last_name: account.last_name, email: account.email }
      : emptyValues,
  );
  const [errors, setErrors] = useState<Errors>({});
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

  // Une erreur affichée est revérifiée à chaque frappe : elle disparaît dès que la saisie est correcte.
  const set = (field: keyof Values) => (value: string) => {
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
  function validateStep(target: SignupStep): boolean {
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
      formRef.current?.querySelector<HTMLInputElement>(`input[name="${name}"]`)?.focus();
    }
    return first === undefined;
  }

  function goNext() {
    if (!validateStep(step)) return;
    if (step === 2 && values.establishment_name.trim() === "") {
      setValues((current) => ({
        ...current,
        establishment_name: current.trade_name.trim() || current.legal_name.trim(),
      }));
    }
    setStep((current) => (current < 3 ? ((current + 1) as SignupStep) : current));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (step < 3) {
      goNext();
      return;
    }
    if (!validateStep(3)) return;
    const formData = new FormData(event.currentTarget);
    startTransition(() => formAction(formData));
  }

  if (state.status === "done") {
    return (
      <section aria-labelledby="inscription-terminee" className="flex flex-col gap-6">
        <MailCheck aria-hidden="true" className="size-8 text-primary" />
        <h2
          id="inscription-terminee"
          ref={headingRef}
          tabIndex={-1}
          className="text-2xl font-semibold outline-none"
        >
          {account ? "Votre entreprise est enregistrée" : "Votre compte est créé"}
        </h2>
        {account ? (
          <p className="text-muted-foreground">
            Votre entreprise et votre premier établissement sont enregistrés : vous pouvez maintenant signaler une
            panne.
          </p>
        ) : (
          <p className="text-muted-foreground">
            Un lien de vérification a été envoyé à{" "}
            <span className="font-medium text-foreground">{state.email}</span>. Ouvrez-le pour confirmer votre
            adresse. Votre entreprise et votre premier établissement sont enregistrés : vous pouvez maintenant
            signaler une panne.
          </p>
        )}
        <Link href="/demandes" className={cn(buttonVariants({ size: "touch" }), "w-full sm:w-auto")}>
          Accéder à mon espace
          <ArrowRight aria-hidden="true" data-icon="inline-end" />
        </Link>
      </section>
    );
  }

  const locked = state.accountCreated;
  const current = STEPS[step - 1];

  return (
    <ConsentErrorContext.Provider value={consentContext}>
      {/* Sans validation automatique du navigateur (les étapes masquées la bloqueraient) :
          chaque étape est vérifiée à « Continuer », les refus de l'API s'affichent sous les champs. */}
      <form ref={formRef} onSubmit={handleSubmit} noValidate className="flex flex-col gap-8">
        <div className="flex flex-col gap-3">
          <ol className="grid grid-cols-3 gap-2" aria-label="Étapes de l'inscription">
            {STEPS.map((item) => (
              <li key={item.step} aria-current={item.step === step ? "step" : undefined}>
                <span
                  aria-hidden="true"
                  className={cn(
                    "block h-1 rounded-full transition-colors duration-300",
                    item.step <= step ? "bg-primary" : "bg-border",
                  )}
                />
                <span className="sr-only">
                  Étape {item.step} : {item.title}
                  {item.step < step ? " (terminée)" : ""}
                </span>
              </li>
            ))}
          </ol>
          <p className="text-sm text-muted-foreground">Étape {step} sur 3</p>
          <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold outline-none">
            {current.title}
          </h2>
        </div>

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

        {/* Étape 2 : l'entreprise (organisation cliente) */}
        <FieldSet hidden={step !== 2} disabled={pending}>
          <FieldLegend className="sr-only">Votre entreprise</FieldLegend>
          <TextField
            label="Raison sociale"
            name="legal_name"
            autoComplete="organization"
            isRequired
            isReadOnly={state.organizationId !== null}
            value={values.legal_name}
            onChange={set("legal_name")}
            errorMessage={errors.legal_name}
            description="Celui de vos factures."
          />
          <TextField
            label="Nom commercial"
            name="trade_name"
            optional
            isReadOnly={state.organizationId !== null}
            value={values.trade_name}
            onChange={set("trade_name")}
            errorMessage={errors.trade_name}
          />
          <TextField
            label="SIRET"
            name="siret"
            inputMode="numeric"
            optional
            isReadOnly={state.organizationId !== null}
            value={values.siret}
            onChange={(value) => set("siret")(siretInput(value))}
            errorMessage={errors.siret}
            description="14 chiffres, sur un extrait Kbis ou une facture."
          />
        </FieldSet>

        {/* Étape 3 : le premier établissement, lieu des interventions */}
        <FieldSet hidden={step !== 3} disabled={pending}>
          <FieldLegend className="sr-only">Votre établissement</FieldLegend>
          <TextField
            label="Nom de l'établissement"
            name="establishment_name"
            isRequired
            value={values.establishment_name}
            onChange={set("establishment_name")}
            errorMessage={errors.establishment_name}
          />
          <SelectField
            label="Type de lieu"
            name="establishment_kind"
            value={values.establishment_kind}
            onChange={set("establishment_kind")}
            placeholder="Choisir…"
            options={ESTABLISHMENT_KIND_OPTIONS}
            error={errors.establishment_kind}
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
            label="Consignes pour trouver le lieu"
            name="access_instructions"
            optional
            multiline
            maxLength={1000}
            inputClassName="min-h-24"
            description={ACCESS_INSTRUCTIONS_HELP}
            value={values.access_instructions}
            onChange={set("access_instructions")}
            errorMessage={errors.access_instructions}
          />
          {locked ? null : legalConsent}
        </FieldSet>

        <div className="flex flex-col-reverse gap-3 border-t border-border pt-6 sm:flex-row sm:justify-between">
          {step > firstStep ? (
            <Button
              type="button"
              variant="ghost"
              size="touch"
              isDisabled={pending}
              onPress={() => setStep((value) => (value - 1) as SignupStep)}
            >
              <ArrowLeft aria-hidden="true" data-icon="inline-start" />
              Retour
            </Button>
          ) : (
            <span aria-hidden="true" />
          )}
          {step < 3 ? (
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
                "Terminer l'inscription"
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
