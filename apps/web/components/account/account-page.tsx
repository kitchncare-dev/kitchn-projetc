import { Suspense, type ReactNode } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";

import { LogoutForm } from "@/components/site/logout-form";
import { ResendVerification } from "@/components/site/resend-verification";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { fetchProfile, fetchSessions } from "@/lib/account/account-server";
import { getSessionContext } from "@/lib/session/context";
import { cn } from "@/lib/utils";

import { LogoutAll } from "./logout-all";
import { PhotoSection } from "./photo-section";
import { PasswordForm } from "./password-form";
import { ProfileForm } from "./profile-form";
import { SessionRow } from "./session-row";
import { ColorSchemeSwitch } from "@/components/ui/color-scheme-switch";
import { Panel } from "@/components/ui/panel";

// P12 : mon compte (docs/web/pages-communes.md, F02) : profil, adresse e-mail, mot de passe, appareils
// connectés, déconnexion. Commune aux espaces restaurateur, technicien et administration ; ouverte depuis le menu
// du profil. En ligne seulement : actions de sécurité du compte.

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Panel id={id} title={title}>
      {children}
    </Panel>
  );
}

async function AccountView({ secondFactorHref }: { secondFactorHref?: string }) {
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
    <div className="flex flex-col gap-4 sm:gap-6">
      <Section id="profile-title" title="Profil">
        <ProfileForm
          initial={{ first_name: profile.first_name, last_name: profile.last_name, phone: profile.phone ?? "" }}
        />
      </Section>

      {/* Un fichier appartient à une organisation : sans organisation (équipe de la plateforme), pas de photo. */}
      {session.organizations.length > 0 ? (
        <Section id="photo-title" title="Photo de profil">
          <PhotoSection
            firstName={session.me.first_name}
            lastName={session.me.last_name}
            hasPhoto={session.me.has_photo === true}
            owner={session.organizations.some((item) => item.type === "TECHNICIAN") ? "technician" : "account"}
          />
        </Section>
      ) : null}

      <Section id="email-title" title="Adresse e-mail">
        <div className="flex flex-col gap-1">
          <p className="font-medium break-all">{profile.email}</p>
          <p className="text-sm text-muted-foreground">{profile.email_verified ? "Vérifiée" : "Non vérifiée"}</p>
        </div>
        {profile.email_verified ? null : <ResendVerification />}
      </Section>

      <Section id="display-title" title="Affichage">
        <p className="max-w-prose text-muted-foreground">
          Thème de tout le site sur cet appareil. « Auto » suit le réglage de votre téléphone ou de votre ordinateur.
        </p>
        <ColorSchemeSwitch className="max-w-xs" />
      </Section>

      <Section id="password-title" title="Mot de passe">
        <PasswordForm />
      </Section>

      {secondFactorHref ? (
        <Section id="mfa-title" title="Second facteur">
          <p className="max-w-prose text-muted-foreground">
            Demandé à chaque connexion pour ouvrir l&apos;administration.
          </p>
          <Link
            href={secondFactorHref}
            className={cn(buttonVariants({ variant: "outline", size: "touch" }), "w-full sm:w-auto sm:self-start")}
          >
            Voir le second facteur
          </Link>
        </Section>
      ) : null}

      <Section id="devices-title" title="Appareils connectés">
        <ul className="divide-y divide-border border-y border-border">
          {ordered.map((item) => (
            <SessionRow key={item.id} session={item} />
          ))}
        </ul>
        <LogoutAll />
      </Section>

      {/* Une ligne, pas une carte entière : une seule action, sans contenu à présenter. */}
      <LogoutForm>
        <Button
          type="submit"
          variant="ghost"
          size="touch"
          className="w-full justify-start gap-3 rounded-xl border border-border px-4"
        >
          <LogOut aria-hidden="true" className="size-5" />
          Se déconnecter
        </Button>
      </LogoutForm>
    </div>
  );
}

export function AccountPage({
  secondFactorHref,
}: {
  /** Administration : page du second facteur. */
  secondFactorHref?: string;
}) {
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
            <AccountView secondFactorHref={secondFactorHref} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
