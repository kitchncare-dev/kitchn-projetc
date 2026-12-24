// Contrôles de la page « Nous contacter », partagés par le formulaire et l'action serveur.

export type ContactField = "name" | "email" | "subject" | "message";

export type ContactValues = Record<ContactField, string>;

export type ContactState = {
  status: "idle" | "error" | "sent";
  /** Erreur générale (service indisponible, trop d'envois). */
  message: string;
  /** Erreurs par champ, affichées sous chacun. */
  errors: Partial<Record<ContactField, string>>;
  values: ContactValues;
};

const LIMITS = { name: 120, subject: 150, message: 5000 } as const;
const MESSAGE_MIN = 10;

export const CONTACT_MESSAGES = {
  name: "Indiquez votre nom.",
  email: "Saisissez une adresse e-mail valide, par exemple nom@exemple.fr.",
  subject: "Indiquez l’objet de votre message.",
  message: `Écrivez votre message (${MESSAGE_MIN} caractères au moins).`,
  throttled: "Trop d’envois rapprochés. Patientez quelques minutes, puis réessayez.",
  unavailable: "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
} as const;

/** Contrôles de forme, les mêmes que l'API : l'écran prévient avant l'envoi. */
export function validateContact(values: ContactValues): ContactState["errors"] {
  const errors: ContactState["errors"] = {};
  if (values.name === "" || values.name.length > LIMITS.name) errors.name = CONTACT_MESSAGES.name;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email) || values.email.length > 254) errors.email = CONTACT_MESSAGES.email;
  if (values.subject === "" || values.subject.length > LIMITS.subject) errors.subject = CONTACT_MESSAGES.subject;
  if (values.message.length < MESSAGE_MIN || values.message.length > LIMITS.message) errors.message = CONTACT_MESSAGES.message;
  return errors;
}
