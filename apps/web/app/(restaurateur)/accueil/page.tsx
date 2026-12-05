import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Plus } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";
import { cn } from "@/lib/utils";

// Accueil de l'espace restaurateur (docs/web/pages-restaurateur.md, R00) : salutation et action principale.

export const metadata: Metadata = { title: "Accueil" };

const dayFormat = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long",
  day: "numeric",
  month: "long",
  timeZone: "Europe/Paris",
});

async function Home() {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  const canCreate = organization.permissions.includes("request.create");

  return (
    <>
      <header>
        <p className="text-sm font-medium tracking-wide text-muted-foreground uppercase">
          {dayFormat.format(new Date())}
        </p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight">
          Bonjour, {session.me.first_name}
        </h1>
        <p className="mt-1 text-muted-foreground">
          Votre cuisine, entre de bonnes mains.
        </p>
      </header>

      <section aria-labelledby="equipement-en-panne" className="mt-10">
        <h2 id="equipement-en-panne" className="text-xl font-semibold">
          Un équipement en panne ?
        </h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Décrivez la panne : un technicien qualifié, à proximité, prend la
          demande. Les frais de déplacement sont affichés avant l&apos;envoi.
        </p>
        {canCreate ? (
          <Link
            href="/demandes/nouvelle"
            // cva ne fusionne pas les classes : cn() remplace le centrage par défaut.
            className={cn(
              buttonVariants({ size: "touch" }),
              "mt-6 w-full justify-between px-4 sm:w-auto sm:gap-6",
            )}
          >
            <span className="flex items-center gap-2">
              <Plus aria-hidden="true" className="size-5" />
              Demander une intervention
            </span>
            <ArrowRight aria-hidden="true" className="size-5" />
          </Link>
        ) : (
          <p className="mt-6 text-sm text-muted-foreground">
            Votre rôle ne permet pas d&apos;envoyer une demande. Demandez-le à
            un responsable de votre organisation.
          </p>
        )}
      </section>
    </>
  );
}

function HomeSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-4">
      <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
      <div className="h-9 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="mt-8 h-14 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function HomePage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<HomeSkeleton />}>
          <Home />
        </Suspense>
      </div>
    </main>
  );
}
