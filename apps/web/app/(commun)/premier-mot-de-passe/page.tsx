import type { Metadata } from "next";
import { redirect } from "next/navigation";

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
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:pt-16">
      <div className="mx-auto flex w-full max-w-prose flex-col gap-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            Bienvenue, {session.me.first_name}
          </h1>
          <p className="text-muted-foreground">
            {team
              ? `${team.trade_name ?? team.legal_name} vous a créé un compte avec un mot de passe provisoire.`
              : "Votre compte a été créé avec un mot de passe provisoire."}{" "}
            Choisissez le vôtre pour continuer : il ne sera connu que de vous.
          </p>
        </div>
        <FirstPasswordForm next={next} />
      </div>
    </main>
  );
}
