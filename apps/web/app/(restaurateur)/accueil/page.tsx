import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ArrowRight, Plus } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { OngoingInterventions } from "@/components/customer/ongoing-interventions";
import { UpcomingSchedule } from "@/components/schedule/upcoming";
import { fetchOngoing } from "@/lib/customer/ongoing-server";
import { fetchCustomerSchedule } from "@/lib/schedule/server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";
import { cn } from "@/lib/utils";

// Accueil de l'espace restaurateur (docs/web/pages-restaurateur.md, R00) : interventions en cours, action
// principale, puis les rendez-vous les plus proches (interventions planifiées, réparations) et le calendrier.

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
  const canRead = organization.permissions.includes("request.read");
  const ownerId = `${organization.id}/${session.me.id}`;
  // Compléments : leur absence n'empêche pas d'afficher l'accueil
  const [ongoing, planned] = canRead
    ? await Promise.all([
        fetchOngoing(session.accessToken, organization.id).catch(() => null),
        fetchCustomerSchedule(session.accessToken, organization.id).catch(() => null),
      ])
    : [null, null];

  return (
    <>
      <header>
        <p className="text-sm font-medium text-muted-foreground first-letter:uppercase">
          {dayFormat.format(new Date())}
        </p>
        {/* Titre de contexte (l'établissement) plutôt que « Bonjour, prénom », souvent saisi en capitales. */}
        <h1 className="mt-1 text-3xl font-bold tracking-tight">
          {organization.trade_name ?? organization.legal_name}
        </h1>
      </header>

      {canRead ? <OngoingInterventions ownerId={ownerId} initial={ongoing} /> : null}

      <section aria-labelledby="equipement-en-panne" className="mt-10">
        <h2 id="equipement-en-panne" className="text-xl font-semibold">
          Un équipement en panne ?
        </h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Les frais de déplacement sont affichés avant l&apos;envoi.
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

      <p className="mt-6">
        <Link href="/pieces" className="font-medium text-primary underline underline-offset-4">
          Chercher une pièce détachée
        </Link>
      </p>

      {canRead ? (
        <div className="mt-12">
          <UpcomingSchedule
            side="customer"
            ownerId={ownerId}
            initial={planned}
          />
        </div>
      ) : null}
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
