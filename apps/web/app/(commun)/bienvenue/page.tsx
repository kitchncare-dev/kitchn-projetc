import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { RotateCw, Store, Wrench } from "lucide-react";

import { EntryMain, EntryTitleSkeleton } from "@/components/site/entry-page";
import { buttonVariants } from "@/components/ui/button-variants";
import { RowsSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { RowLink, RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { apiFetch } from "@/lib/api/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { getSessionContext } from "@/lib/session/context";
import { FIRST_PASSWORD, WELCOME } from "@/lib/session/spaces";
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
    <Notice
      tone="warning"
      role="alert"
      title={`${what} ne peuvent pas être affichées pour le moment.`}
      action={
        <a href={retryHref} className={buttonVariants({ variant: "outline" })}>
          <RotateCw aria-hidden="true" />
          Réessayer
        </a>
      }
    >
      Le service ne répond pas. Réessayez dans quelques instants.
    </Notice>
  );
}

const PROFILES = [
  {
    href: "/bienvenue/restaurateur",
    title: "Je suis restaurateur",
    description: "Vous signalez les pannes des équipements de vos établissements.",
    Icon: Store,
  },
  {
    href: "/bienvenue/technicien",
    title: "Je suis technicien",
    description: "Vous intervenez sur les équipements de cuisine professionnelle.",
    Icon: Wrench,
  },
];

async function Welcome({ searchParams }: { searchParams: SearchParams }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(WELCOME)}`);
  const raw = (await searchParams).suite;
  const suite = typeof raw === "string" ? safeNextPath(raw, "") : "";
  const here = suite ? `${WELCOME}?suite=${encodeURIComponent(suite)}` : WELCOME;
  if (session.me.provisional_account) redirect(`${FIRST_PASSWORD}?suite=${encodeURIComponent(here)}`);
  const greeting = `Bienvenue, ${session.me.first_name}`;

  // Étape 1 : documents légaux, seuls à l'écran tant qu'ils ne sont pas acceptés.
  const pendingIds = session.me.pending_legal_document_ids;
  if (pendingIds.length > 0) {
    const documents = await pendingDocuments(pendingIds);
    return (
      <EntryMain title={greeting}>
        {documents && documents.length > 0 ? (
          <LegalAcceptance documents={documents} suite={suite} />
        ) : (
          <Unavailable what="Les nouvelles conditions d’utilisation" retryHref={here} />
        )}
      </EntryMain>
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
      <EntryMain title="Invitations en attente">
        <Invitations invitations={invitations ?? []} />
        <Link
          href="/"
          prefetch={false}
          className={cn(buttonVariants({ variant: "secondary" }), "self-start")}
        >
          Revenir à mon espace
        </Link>
      </EntryMain>
    );
  }

  const invited = Boolean(invitations && invitations.length > 0);
  return (
    <EntryMain
      title={greeting}
      intro={
        <p>
          {invited
            ? "Rejoignez l’organisation qui vous invite, ou créez votre propre espace."
            : "Dites-nous comment vous utilisez Kitchn pour ouvrir votre espace."}
        </p>
      }
    >
      {/* Étape 2 : invitations en attente. */}
      {invitations === null ? <Unavailable what="Vos invitations" retryHref={here} /> : null}
      {invitations && invited ? <Invitations invitations={invitations} /> : null}

      {/* Étape 3 : choix du profil. */}
      <section aria-labelledby="profil-titre" className="flex flex-col gap-4">
        <h2 id="profil-titre" className="text-xl font-bold">
          {invited ? "Ou créez votre espace" : "Votre profil"}
        </h2>
        <RowList>
          {PROFILES.map(({ href, title, description, Icon }) => (
            <li key={href}>
              <RowLink
                href={href}
                lead={
                  <span className="flex size-12 shrink-0 items-center justify-center rounded-md bg-muted">
                    <Icon aria-hidden="true" className="size-6" />
                  </span>
                }
              >
                <RowTitle className="text-lg">{title}</RowTitle>
                <RowMeta>{description}</RowMeta>
              </RowLink>
            </li>
          ))}
        </RowList>
      </section>
    </EntryMain>
  );
}

export default function WelcomePage({ searchParams }: PageProps<"/bienvenue">) {
  return (
    <Suspense
      fallback={
        <EntryMain title={<EntryTitleSkeleton />}>
          <RowsSkeleton rows={2} />
        </EntryMain>
      }
    >
      <Welcome searchParams={searchParams} />
    </Suspense>
  );
}
