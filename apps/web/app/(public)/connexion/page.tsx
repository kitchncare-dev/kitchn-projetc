import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

import { LoginForm } from "./login-form";

// P02 : connexion (docs/web/pages-communes.md, F02).

export const metadata: Metadata = {
  title: "Se connecter",
};

export default function LoginPage() {
  return (
    <>
      <SiteHeader showLogin={false} />
      <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:pt-24">
        <div className="mx-auto w-full max-w-sm">
          <h1 className="text-3xl font-semibold tracking-tight">Se connecter</h1>
          <p className="mt-2 text-muted-foreground">Avec l&apos;adresse e-mail de votre compte Kitchn.</p>

          <div className="mt-8">
            <LoginForm />
          </div>

          <p className="mt-10 border-t border-border pt-6 text-muted-foreground">
            Pas encore de compte ?{" "}
            <Link href="/inscription" className="font-medium text-primary underline underline-offset-4">
              Créer un compte
            </Link>
          </p>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
