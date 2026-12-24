import { Suspense } from "react";
import Link from "next/link";
import { LogOut } from "lucide-react";

import { LogoutForm } from "@/components/site/logout-form";
import { ResendVerification } from "@/components/site/resend-verification";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { ColorSchemeSwitch } from "@/components/ui/color-scheme-switch";
import { FormSection } from "@/components/ui/form-section";
import { FormSkeleton, Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { fetchProfile, fetchSessions } from "@/lib/account/account-server";
import { getSessionContext } from "@/lib/session/context";

import { LogoutAll } from "./logout-all";
import { PasswordForm } from "./password-form";
import { ProfileForm } from "./profile-form";
import { SessionRow } from "./session-row";

// P12 : mon compte (docs/web/pages-communes.md, F02) : profil, adresse e-mail, mot de passe, appareils
// connectés, déconnexion. Commune aux espaces restaurateur, technicien et administration ; ouverte depuis le menu
// du profil. En ligne seulement : actions de sécurité du compte.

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
    <>
      <Fronton
        title={`${profile.first_name} ${profile.last_name}`}
        eyebrow="Mon compte"
        meta={<span className="break-all">{profile.email}</span>}
        status={
          profile.email_verified ? (
            <Status tone="done">Adresse e-mail vérifiée</Status>
          ) : (
            <Status tone="wait">Adresse e-mail non vérifiée</Status>
          )
        }
      />
      <PageBody>
        {profile.email_verified ? null : (
          <Notice tone="warning" title="Vérifiez votre adresse e-mail" action={<ResendVerification />}>
            Vos devis, codes et rappels y sont envoyés.
          </Notice>
        )}

        <FormSection split title="Profil" description="Votre nom s’affiche en entier dans votre organisation, abrégé ailleurs.">
          <ProfileForm
            initial={{ first_name: profile.first_name, last_name: profile.last_name, phone: profile.phone ?? "" }}
          />
        </FormSection>

        <FormSection
          split
          title="Affichage"
          description="Pour cet appareil. « Auto » suit le réglage de votre téléphone ou de votre ordinateur."
        >
          <ColorSchemeSwitch className="max-w-sm" />
        </FormSection>

        <FormSection split title="Mot de passe" description="Vos autres appareils seront déconnectés.">
          <PasswordForm />
        </FormSection>

        {secondFactorHref ? (
          <FormSection split title="Second facteur" description="Demandé à chaque connexion pour ouvrir l’administration.">
            <Link href={secondFactorHref} className={buttonVariants({ variant: "outline", className: "self-start" })}>
              Voir le second facteur
            </Link>
          </FormSection>
        ) : null}

        <FormSection split title="Appareils connectés">
          <ul className="divide-y divide-border border-y border-border">
            {ordered.map((item) => (
              <SessionRow key={item.id} session={item} />
            ))}
          </ul>
          <div className="flex flex-wrap items-start gap-3">
            <LogoutForm>
              <Button type="submit" variant="secondary">
                <LogOut aria-hidden="true" />
                Se déconnecter
              </Button>
            </LogoutForm>
            <LogoutAll />
          </div>
        </FormSection>
      </PageBody>
    </>
  );
}

export function AccountPage({
  secondFactorHref,
}: {
  /** Administration : page du second facteur. */
  secondFactorHref?: string;
}) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <PageSkeleton title="Mon compte">
            <FormSkeleton />
          </PageSkeleton>
        }
      >
        <AccountView secondFactorHref={secondFactorHref} />
      </Suspense>
    </main>
  );
}
