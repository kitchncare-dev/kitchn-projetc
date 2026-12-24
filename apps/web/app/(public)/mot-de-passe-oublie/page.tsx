import type { Metadata } from "next";

import { EntryPage } from "@/components/site/entry-page";
import { BackLink } from "@/components/ui/fronton";

import { ForgotPasswordForm } from "./forgot-form";

// P04 : mot de passe oublié (docs/web/pages-communes.md, F02).

export const metadata: Metadata = {
  title: "Mot de passe oublié",
};

export default function ForgotPasswordPage() {
  return (
    <EntryPage
      showLogin={false}
      back={<BackLink href="/connexion">Se connecter</BackLink>}
      title="Mot de passe oublié"
      intro={
        <p>
          Indiquez l&apos;adresse e-mail de votre compte : vous recevrez un lien pour choisir un nouveau mot de passe.
        </p>
      }
    >
      <ForgotPasswordForm />
    </EntryPage>
  );
}
