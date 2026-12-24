import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { EntryMain } from "@/components/site/entry-page";
import { RowsSkeleton } from "@/components/ui/fronton";
import { safeNextPath } from "@/lib/safe-redirect";
import { getSessionContext } from "@/lib/session/context";
import { SPACE_LABELS, roleLabel } from "@/lib/session/labels";
import { CHOOSE_SPACE, FIRST_PASSWORD, WELCOME } from "@/lib/session/spaces";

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

  if (session.me.provisional_account) redirect(`${FIRST_PASSWORD}?suite=${encodeURIComponent(here)}`);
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
    <EntryMain
      title="Choisir un espace"
      intro={
        <p>
          {suite
            ? "Plusieurs de vos organisations peuvent ouvrir cette page. Choisissez celle avec laquelle continuer."
            : "Vous faites partie de plusieurs organisations. Choisissez celle avec laquelle travailler."}
        </p>
      }
    >
      <SpaceList rows={rows} suite={suite} />
    </EntryMain>
  );
}

export default function ChooseSpacePage({ searchParams }: PageProps<"/choisir-un-espace">) {
  return (
    <Suspense
      fallback={
        <EntryMain title="Choisir un espace">
          <RowsSkeleton rows={2} />
        </EntryMain>
      }
    >
      <Spaces searchParams={searchParams} />
    </Suspense>
  );
}
