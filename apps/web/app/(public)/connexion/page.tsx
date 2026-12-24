import type { Metadata } from "next";
import Link from "next/link";

import { EntryAside, EntryPage } from "@/components/site/entry-page";

import { LoginForm } from "./login-form";

// P02 : connexion (docs/web/pages-communes.md, F02). Pas de connexion par un compte Google tant qu'il n'y a pas d'ADR.

export const metadata: Metadata = {
  title: "Se connecter",
};

export default function LoginPage() {
  return (
    <EntryPage
      showLogin={false}
      title="Se connecter"
      intro={<p>Un seul compte, que vous soyez restaurateur ou technicien.</p>}
    >
      <LoginForm />
      <EntryAside>
        Pas encore de compte ?{" "}
        <Link href="/inscription" className="inline-flex min-h-11 items-center text-anchor">
          Créer un compte
        </Link>
      </EntryAside>
    </EntryPage>
  );
}
