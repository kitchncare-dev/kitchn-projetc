import type { Metadata } from "next";
import Link from "next/link";

import { SiteFooter, SiteHeader } from "@/components/site/site-chrome";

import { ContactForm } from "./contact-form";

// P07 : nous contacter, sans compte (docs/web/pages-communes.md).

export const metadata: Metadata = {
  title: "Nous contacter",
  description: "Une question sur Kitchn ? Écrivez à l'équipe, nous vous répondons par e-mail.",
};

export default function ContactPage() {
  return (
    <>
      <SiteHeader />
      <main id="contenu" className="flex-1 pt-10 pb-16 sm:pt-16 lg:pt-24">
        <div className="mx-auto grid w-full max-w-6xl gap-10 px-4 sm:px-8 lg:grid-cols-12 lg:gap-8">
          <div className="flex flex-col gap-4 lg:col-span-5">
            <h1 className="text-3xl font-bold tracking-tight text-balance">Nous contacter</h1>
            <p className="max-w-prose text-muted-foreground">
              Une question sur le service, une demande de partenariat ou un souci avec votre compte ? Écrivez-nous :
              l&apos;équipe vous répond par e-mail.
            </p>
            <p className="max-w-prose text-muted-foreground">
              Vous avez déjà un compte et une intervention en cours ? Le plus rapide est d&apos;écrire au technicien
              depuis la demande, après vous être{" "}
              <Link href="/connexion" className="font-medium text-primary underline underline-offset-4">
                connecté
              </Link>
              .
            </p>
          </div>
          <div className="lg:col-span-6 lg:col-start-7">
            <ContactForm />
          </div>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
