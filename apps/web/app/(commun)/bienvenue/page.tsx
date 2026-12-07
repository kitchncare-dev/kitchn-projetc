import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronRight, RotateCw } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { apiFetch } from "@/lib/api/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { getSessionContext } from "@/lib/session/context";
import { WELCOME } from "@/lib/session/spaces";
import { cn } from "@/lib/utils";

import { Invitations, type Invitation } from "./invitations";
import { LegalAcceptance, type PendingDocument } from "./legal-acceptance";

// P10 : premiers pas (docs/web/pages-communes.md ; F02, F04, F10). Affichée tant que la personne n'a aucune
// organisation ou a des documents légaux à accepter. Étapes : 1. documents légaux ; 2. invitations ;
// 3. choix du profil. Les données viennent de l'API à chaque visite : rien n'est gardé sur l'appareil.

export const metadata: Metadata = { title: "Bienvenue" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function isDocument(value: unknown): value is PendingDocument {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string" && typeof item.type === "string" && typeof item.version === "string";
}

/** Versions en vigueur parmi celles à accepter ; `null` si l'API ne répond pas. */
async function pendingDocuments(ids: string[]): Promise<PendingDocument[] | null> {
  try {
    const response = await apiFetch("/v1/legal-documents/current");
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (!Array.isArray(body)) return null;
    return body.filter(isDocument).filter((document) => ids.includes(document.id));
  } catch {
    return null;
  }
}

/** Invitations en attente ; `null` si l'API ne répond pas (le choix du profil reste possible). */
async function pendingInvitations(accessToken: string): Promise<Invitation[] | null> {
  try {
    const response = await apiFetch("/v1/me/invitations", { accessToken });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    return Array.isArray(body) ? (body as Invitation[]) : null;
  } catch {
    return null;
  }
}

function Unavailable({ what, retryHref }: { what: string; retryHref: string }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-3 border-y border-border py-6">
      <p className="font-medium">{what} ne peuvent pas être affichées pour le moment.</p>
      <p className="text-muted-foreground">Le service ne répond pas. Réessayez dans quelques instants.</p>
      <a href={retryHref} className={cn(buttonVariants({ variant: "outline", size: "touch" }))}>
        <RotateCw aria-hidden="true" data-icon="inline-start" />
        Réessayer
      </a>
    </div>
  );
}

const PROFILES = [
  {
    href: "/bienvenue/restaurateur",
    title: "Je suis restaurateur",
    description: "Vous signalez les pannes des équipements de vos établissements.",
  },
  {
    href: "/bienvenue/technicien",
    title: "Je suis technicien",
    description: "Vous intervenez sur les équipements de cuisine professionnelle.",
  },
];

async function Welcome({ searchParams }: { searchParams: SearchParams }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(WELCOME)}`);
  const raw = (await searchParams).suite;
  const suite = typeof raw === "string" ? safeNextPath(raw, "") : "";
  const here = suite ? `${WELCOME}?suite=${encodeURIComponent(suite)}` : WELCOME;
  const greeting = (
    <h1 className="text-3xl font-semibold tracking-tight">Bienvenue, {session.me.first_name}</h1>
  );

  // Étape 1 : documents légaux, seuls à l'écran tant qu'ils ne sont pas acceptés.
  const pendingIds = session.me.pending_legal_document_ids;
  if (pendingIds.length > 0) {
    const documents = await pendingDocuments(pendingIds);
    return (
      <div className="flex flex-col gap-10">
        {greeting}
        {documents && documents.length > 0 ? (
          <LegalAcceptance documents={documents} suite={suite} />
        ) : (
          <Unavailable what="Les nouvelles conditions d'utilisation" retryHref={here} />
        )}
      </div>
    );
  }

  const invitations = await pendingInvitations(session.accessToken);
  const hasOrganization = session.organizations.length > 0;
  // Premiers pas déjà faits et aucune invitation à traiter : retour à l'adresse demandée, ou à l'accueil de l'espace.
  // Une invitation reste visible ici pour un membre d'une autre organisation (aucun e-mail d'invitation pour l'instant).
  if (hasOrganization && !(invitations && invitations.length > 0))
    redirect(suite && !suite.startsWith(WELCOME) ? suite : "/");

  if (hasOrganization) {
    return (
      <div className="flex flex-col gap-10">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-semibold tracking-tight">Invitations en attente</h1>
          <p className="text-muted-foreground">
            Rejoindre une organisation l&apos;ajoute à vos espaces : vous passerez de l&apos;une à l&apos;autre
            depuis le menu de votre profil.
          </p>
        </div>
        <Invitations invitations={invitations ?? []} />
        <Link
          href="/"
          prefetch={false}
          className={cn(buttonVariants({ variant: "ghost", size: "touch" }), "self-start")}
        >
          Revenir à mon espace
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-2">
        {greeting}
        <p className="text-muted-foreground">
          {invitations && invitations.length > 0
            ? "Rejoignez l'organisation qui vous invite, ou créez votre propre espace."
            : "Dites-nous comment vous utilisez Kitchn pour ouvrir votre espace."}
        </p>
      </div>

      {/* Étape 2 : invitations en attente. */}
      {invitations === null ? (
        <Unavailable what="Vos invitations" retryHref={here} />
      ) : invitations.length > 0 ? (
        <Invitations invitations={invitations} />
      ) : null}

      {/* Étape 3 : choix du profil. */}
      <section aria-labelledby="profil-titre" className="flex flex-col gap-4">
        <h2 id="profil-titre" className="text-xl font-semibold">
          {invitations && invitations.length > 0 ? "Ou créez votre espace" : "Votre profil"}
        </h2>
        <ul className="divide-y divide-border border-y border-border">
          {PROFILES.map((profile) => (
            <li key={profile.href}>
              <Link
                href={profile.href}
                className="group flex min-h-16 items-center justify-between gap-4 py-4 focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className="min-w-0">
                  <span className="block font-medium group-hover:underline">{profile.title}</span>
                  <span className="block text-sm text-muted-foreground">{profile.description}</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function WelcomeSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-10">
      <span className="sr-only">Chargement</span>
      <div className="flex flex-col gap-3">
        <span className="h-9 w-2/3 animate-pulse rounded-md bg-muted" />
        <span className="h-5 w-full animate-pulse rounded-md bg-muted" />
      </div>
      <div className="flex flex-col gap-4">
        <span className="h-7 w-40 animate-pulse rounded-md bg-muted" />
        <div className="divide-y divide-border border-y border-border">
          {[0, 1].map((index) => (
            <div key={index} className="flex flex-col gap-2 py-4">
              <span className="h-5 w-1/2 animate-pulse rounded-md bg-muted" />
              <span className="h-4 w-3/4 animate-pulse rounded-md bg-muted" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function WelcomePage({ searchParams }: PageProps<"/bienvenue">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<WelcomeSkeleton />}>
          <Welcome searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
