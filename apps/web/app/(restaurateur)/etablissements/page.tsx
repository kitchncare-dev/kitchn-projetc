import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Archive, Plus } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { RowLink, RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { Status } from "@/components/ui/status";
import { fetchEstablishments } from "@/lib/customer/establishments-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";

// R20 : établissements de l'organisation (docs/web/pages-restaurateur.md, F04). Une ligne ouvre la fiche (R21).

export const metadata: Metadata = { title: "Établissements" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Establishments({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  if (!organization.permissions.includes("establishment.read"))
    return (
      <>
        <Fronton title="Établissements" />
        <PageBody>
          <Notice tone="plain">Votre rôle ne donne pas accès aux établissements.</Notice>
        </PageBody>
      </>
    );

  const archived = first((await searchParams).archives) === "1";
  const list = await fetchEstablishments(session.accessToken, organization.id, archived);
  if (!list) return null; // session perdue : proxy.ts redirige à la prochaine navigation
  const canCreate = organization.permissions.includes("establishment.create");

  return (
    <>
      <Fronton
        title="Établissements"
        action={
          canCreate ? (
            <Link href="/etablissements/nouveau" className={buttonVariants({ size: "touch" })}>
              <Plus aria-hidden="true" />
              Ajouter un établissement
            </Link>
          ) : undefined
        }
      />
      <PageBody className="gap-5">
        {list.items.length === 0 ? (
          <EmptyState title="Aucun établissement">
            Un établissement, c&apos;est une adresse où un technicien peut intervenir, avec ses équipements.
          </EmptyState>
        ) : (
          <RowList>
            {list.items.map((item) => (
              <li key={item.id}>
                <RowLink
                  href={`/etablissements/${encodeURIComponent(item.id)}`}
                  trail={item.archived_at ? <Status tone="off">Archivé</Status> : undefined}
                >
                  <RowTitle className={item.archived_at ? "text-muted-foreground" : undefined}>{item.name}</RowTitle>
                  <RowMeta>
                    {[item.address_line1, [item.postal_code, item.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
                  </RowMeta>
                </RowLink>
              </li>
            ))}
          </RowList>
        )}
        <Link
          href={archived ? "/etablissements" : "/etablissements?archives=1"}
          className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-anchor"
        >
          <Archive aria-hidden="true" className="size-4" />
          {archived ? "Masquer les archivés" : "Voir aussi les archivés"}
        </Link>
      </PageBody>
    </>
  );
}

export default function EstablishmentsPage({ searchParams }: PageProps<"/etablissements">) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Établissements" action />}>
        <Establishments searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
