import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { safeNextPath } from "@/lib/safe-redirect";
import { getSessionContext } from "@/lib/session/context";
import { SPACE_LABELS, roleLabel } from "@/lib/session/labels";
import { CHOOSE_SPACE, WELCOME } from "@/lib/session/spaces";

import { SpaceList, type SpaceRow } from "./space-list";

// P11 : choix de l'espace (docs/web/pages-communes.md ; F04). Une ligne par organisation (GET /v1/me/organizations,
// lu par le contexte de session) ; « Ouvrir » pose l'organisation active et mène à son espace.
// shortcut: le lien « Administration » (permissions plateforme) viendra avec l'espace d'administration (A01).

export const metadata: Metadata = { title: "Choisir un espace" };

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function Spaces({ searchParams }: { searchParams: SearchParams }) {
  const session = await getSessionContext();
  if (!session) redirect(`/connexion?suite=${encodeURIComponent(CHOOSE_SPACE)}`);
  const raw = (await searchParams).suite;
  const suite = typeof raw === "string" ? safeNextPath(raw, "") : "";
  const here = suite ? `${CHOOSE_SPACE}?suite=${encodeURIComponent(suite)}` : CHOOSE_SPACE;

  // Documents légaux à accepter, ou aucune organisation : premiers pas d'abord.
  if (session.me.pending_legal_document_ids.length > 0)
    redirect(`${WELCOME}?suite=${encodeURIComponent(here)}`);
  if (session.organizations.length === 0) redirect(WELCOME);

  const rows: SpaceRow[] = session.organizations.map((organization) => ({
    id: organization.id,
    name: organization.trade_name ?? organization.legal_name,
    space: SPACE_LABELS[organization.type] ?? "Espace",
    role: roleLabel(organization.role),
    suspended: organization.status === "SUSPENDED",
    current: organization.id === session.activeOrganizationId,
  }));

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight">Choisir un espace</h1>
        <p className="text-muted-foreground">
          {suite
            ? "Plusieurs de vos organisations peuvent ouvrir cette page. Choisissez celle avec laquelle continuer."
            : "Vous faites partie de plusieurs organisations. Choisissez celle avec laquelle travailler."}
        </p>
      </div>
      <SpaceList rows={rows} suite={suite} />
      <p className="text-sm text-muted-foreground">
        Vous pourrez changer d&apos;espace à tout moment depuis le menu de votre profil.
      </p>
    </div>
  );
}

function SpacesSkeleton() {
  return (
    <div aria-busy="true" className="flex flex-col gap-8">
      <span className="sr-only">Chargement de vos espaces</span>
      <div className="flex flex-col gap-3">
        <span className="h-9 w-2/3 animate-pulse rounded-md bg-muted" />
        <span className="h-5 w-full animate-pulse rounded-md bg-muted" />
      </div>
      <div className="divide-y divide-border border-y border-border">
        {[0, 1].map((index) => (
          <div key={index} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-1 flex-col gap-2">
              <span className="h-5 w-1/2 animate-pulse rounded-md bg-muted" />
              <span className="h-4 w-1/3 animate-pulse rounded-md bg-muted" />
            </div>
            <span className="h-11 w-full animate-pulse rounded-md bg-muted sm:w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function ChooseSpacePage({ searchParams }: PageProps<"/choisir-un-espace">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <Suspense fallback={<SpacesSkeleton />}>
          <Spaces searchParams={searchParams} />
        </Suspense>
      </div>
    </main>
  );
}
