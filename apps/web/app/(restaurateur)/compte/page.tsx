import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";

import { LogoutForm } from "@/components/site/logout-form";
import { ResendVerification } from "@/components/site/resend-verification";
import { Button } from "@/components/ui/button";
import { fetchProfile, fetchSessions } from "@/lib/account/account-server";
import { getSessionContext } from "@/lib/session/context";

import { LogoutAll } from "./logout-all";
import { PasswordForm } from "./password-form";
import { ProfileForm } from "./profile-form";
import { SessionRow } from "./session-row";

// P12 : mon compte (docs/web/pages-communes.md, F02) : profil, adresse e-mail, mot de passe, appareils
// connectés, déconnexion. Ouverte depuis le menu du profil. En ligne seulement : actions de sécurité du compte.

export const metadata: Metadata = { title: "Mon compte" };

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4">
      <h2 id={id} className="text-xl font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

async function AccountView() {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà redirigé
  const [profile, sessions] = await Promise.all([
    fetchProfile(session.accessToken),
    fetchSessions(session.accessToken),
  ]);
  if (!profile || !sessions) return null; // session perdue
  const ordered = [...sessions].sort(
    (a, b) => Number(b.current) - Number(a.current) || b.last_used_at.localeCompare(a.last_used_at),
  );

  return (
    <div className="flex flex-col gap-12">
      <Section id="profile-title" title="Profil">
        <ProfileForm
          initial={{ first_name: profile.first_name, last_name: profile.last_name, phone: profile.phone ?? "" }}
        />
      </Section>

      <Section id="email-title" title="Adresse e-mail">
        <div className="flex flex-col gap-1">
          <p className="font-medium break-all">{profile.email}</p>
          <p className="text-sm text-muted-foreground">{profile.email_verified ? "Vérifiée" : "Non vérifiée"}</p>
        </div>
        {profile.email_verified ? null : <ResendVerification />}
      </Section>

      <Section id="password-title" title="Mot de passe">
        <PasswordForm />
      </Section>

      <Section id="devices-title" title="Appareils connectés">
        <ul className="divide-y divide-border border-y border-border">
          {ordered.map((item) => (
            <SessionRow key={item.id} session={item} />
          ))}
        </ul>
        <LogoutAll />
      </Section>

      <Section id="logout-title" title="Déconnexion">
        <LogoutForm>
          <Button type="submit" variant="outline" size="touch" className="w-full sm:w-auto">
            Se déconnecter
          </Button>
        </LogoutForm>
      </Section>
    </div>
  );
}

export default function AccountPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Mon compte</h1>
        <div className="mt-8">
          <Suspense
            fallback={
              <div aria-hidden="true" className="flex flex-col gap-6">
                <div className="h-56 animate-pulse rounded-md bg-muted" />
                <div className="h-40 animate-pulse rounded-md bg-muted" />
              </div>
            }
          >
            <AccountView />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
