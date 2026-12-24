import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { EntryMain } from "@/components/site/entry-page";
import { safeNextPath } from "@/lib/safe-redirect";
import { getSessionContext } from "@/lib/session/context";
import { FIRST_PASSWORD } from "@/lib/session/spaces";

import { FirstPasswordForm } from "./first-password-form";

// Premier mot de passe (R14) : un technicien ajouté par sa société ou son CHR reçoit un mot de passe provisoire.
// Il en choisit un avant toute autre page ; l'API refuse le reste tant qu'il ne l'a pas fait.

export const metadata: Metadata = { title: "Choisir votre mot de passe" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export default async function FirstPasswordPage({ searchParams }: { searchParams: SearchParams }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(FIRST_PASSWORD)}`);
  const raw = (await searchParams).suite;
  const suite = typeof raw === "string" ? safeNextPath(raw, "/") : "/";
  const next = suite.startsWith(FIRST_PASSWORD) ? "/" : suite;
  // Déjà fait (autre onglet, retour arrière) : on continue.
  if (!session.me.provisional_account) redirect(next);
  const team = session.organizations[0];

  return (
    <EntryMain
      title={`Bienvenue, ${session.me.first_name}`}
      intro={
        <p>
          {team
            ? `${team.trade_name ?? team.legal_name} vous a créé un compte avec un mot de passe provisoire.`
            : "Votre compte a été créé avec un mot de passe provisoire."}{" "}
          Choisissez le vôtre pour continuer : il ne sera connu que de vous.
        </p>
      }
    >
      <FirstPasswordForm next={next} />
    </EntryMain>
  );
}
