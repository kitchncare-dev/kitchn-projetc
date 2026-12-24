import type { Metadata } from "next";
import Link from "next/link";

import { EntryPage } from "@/components/site/entry-page";

import { ContactForm } from "./contact-form";

// P07 : nous contacter, sans compte (docs/web/pages-communes.md).

export const metadata: Metadata = {
  title: "Nous contacter",
  description: "Une question sur Kitchn ? Écrivez à l'équipe, nous vous répondons par e-mail.",
};

export default function ContactPage() {
  return (
    <EntryPage
      title="Nous contacter"
      intro={
        <>
          <p>
            Une question sur le service, une demande de partenariat ou un souci avec votre compte ? L&apos;équipe vous répond
            par e-mail.
          </p>
          <p>
            Une intervention est en cours ? Le plus rapide est d&apos;écrire au technicien depuis la demande, après vous être{" "}
            <Link href="/connexion" className="text-anchor">
              connecté
            </Link>
            .
          </p>
        </>
      }
    >
      <ContactForm />
    </EntryPage>
  );
}
