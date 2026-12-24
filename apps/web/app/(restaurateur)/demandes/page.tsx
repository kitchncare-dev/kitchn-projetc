import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CircleCheck, Plus } from "lucide-react";

import { DismissibleConfirmation } from "@/components/site/dismissible-confirmation";
import { buttonVariants } from "@/components/ui/button-variants";
import { Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { TabLinks } from "@/components/ui/tab-links";
import { withoutParam } from "@/lib/url-params";
import { REQUEST_VIEWS, parsePage, parseView, viewHref } from "@/lib/customer/requests";
import { fetchPendingQuotes } from "@/lib/customer/pending-quotes-server";
import { fetchRequestsPage } from "@/lib/customer/requests-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

import { RequestsList } from "./requests-list";

// R01 : mes demandes (docs/web/pages-restaurateur.md, F13), accueil de l'espace restaurateur. Vue « En cours » par
// défaut (recherche d'un technicien puis toutes les étapes qui suivent), « Clôturées » (la dernière d'abord, bouton
// « Noter » tant que l'avis est possible) et « Brouillons ».
// Premier affichage rendu ici, puis la liste vit dans le cache client (ADR 0013) : lisible hors ligne.
// Une ligne ouvre le suivi de la demande (R03) ; un brouillon se reprend dans « Nouvelle demande ».

export const metadata: Metadata = { title: "Demandes" };

const first = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] : value;

async function Requests({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé

  const params = await searchParams;
  const view = parseView(first(params.vue));
  const page = parsePage(first(params.page));
  const justSent = first(params.envoyee) === "1";
  const canCreate = organization.permissions.includes("request.create");

  if (!organization.permissions.includes("request.read")) {
    return (
      <>
        <Fronton title="Demandes" />
        <PageBody>
          <Notice tone="plain">
            Votre rôle dans {organization.trade_name ?? organization.legal_name} ne donne pas accès aux demandes
            d&apos;intervention. Demandez-le à un responsable de votre organisation.
          </Notice>
        </PageBody>
      </>
    );
  }

  const initial = await fetchRequestsPage(session.accessToken, organization.id, view, page);
  if (!initial) return null; // session perdue : proxy.ts redirige à la prochaine navigation
  const quotes = view === "en-cours" ? await fetchPendingQuotes(session.accessToken, initial.items) : [];

  return (
    <>
      <Fronton
        title="Demandes"
        action={
          canCreate ? (
            <Link href="/demandes/nouvelle" className={buttonVariants({ size: "touch" })}>
              <Plus aria-hidden="true" />
              Nouvelle demande
            </Link>
          ) : undefined
        }
        tabs={
          <TabLinks
            label="Afficher les demandes"
            items={REQUEST_VIEWS.map((item) => ({
              key: item.value,
              label: item.label,
              href: viewHref(item.value),
              current: item.value === view,
              count: item.value === view ? initial.total : undefined,
            }))}
          />
        }
      />
      <PageBody className="gap-6">
        {justSent ? (
          <DismissibleConfirmation href={withoutParam("/demandes", params, "envoyee")}>
            <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success" />
            <span>
              <span className="block font-semibold">Demande envoyée</span>
              <span className="block text-sm">Vous serez averti dès qu&apos;un technicien l&apos;accepte.</span>
            </span>
          </DismissibleConfirmation>
        ) : null}
        <RequestsList
          key={`${view}:${page}`}
          organizationId={organization.id}
          view={view}
          page={page}
          initial={initial}
          quotes={quotes}
        />
      </PageBody>
    </>
  );
}

export default function RequestsPage({ searchParams }: PageProps<"/demandes">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Demandes" action tabs />}>
        <Requests searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
