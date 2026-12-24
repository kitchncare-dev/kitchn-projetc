import type { Metadata } from "next";
import Link from "next/link";
import { Store, Wrench } from "lucide-react";

import { EntryAside, EntryPage } from "@/components/site/entry-page";
import { RowLink, RowList, RowTitle } from "@/components/ui/row-list";

// P03 : choix du profil avant l'inscription. Restaurateur et technicien n'ont pas le même formulaire.

export const metadata: Metadata = {
  title: "Créer un compte",
};

const PROFILES = [
  {
    href: "/inscription/restaurateur",
    title: "Je suis restaurateur",
    text: "Café, hôtel ou restaurant : vous signalez les pannes de vos équipements et suivez les interventions.",
    Icon: Store,
  },
  {
    href: "/inscription/technicien",
    title: "Je suis technicien",
    text: "Vous réparez les équipements de cuisine professionnelle : vous recevez des demandes dans votre zone, une fois votre dossier vérifié.",
    Icon: Wrench,
  },
];

export default function SignupChoicePage() {
  return (
    <EntryPage
      title="Créer un compte"
      intro={<p>Le formulaire n&apos;est pas le même selon votre métier. Dites-nous qui vous êtes.</p>}
    >
      <RowList>
        {PROFILES.map(({ href, title, text, Icon }) => (
          <li key={href}>
            <RowLink
              href={href}
              lead={
                <span className="flex size-12 shrink-0 items-center justify-center self-start rounded-md bg-muted">
                  <Icon aria-hidden="true" className="size-6" />
                </span>
              }
            >
              <RowTitle className="font-heading text-xl font-bold">{title}</RowTitle>
              <span className="text-muted-foreground">{text}</span>
            </RowLink>
          </li>
        ))}
      </RowList>
      <EntryAside>
        Déjà un compte ?{" "}
        <Link href="/connexion" className="inline-flex min-h-11 items-center text-anchor">
          Se connecter
        </Link>
      </EntryAside>
    </EntryPage>
  );
}
