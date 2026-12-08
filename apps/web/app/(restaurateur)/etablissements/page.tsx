import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Plus } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { fetchEstablishments } from "@/lib/customer/establishments-server";
import { getSessionContext } from "@/lib/session/context";
import { customerOrganization } from "@/lib/session/organizations";
import { cn } from "@/lib/utils";

// R20 : établissements de l'organisation (docs/web/pages-restaurateur.md, F04). Une ligne ouvre la fiche (R21).

export const metadata: Metadata = { title: "Établissements" };

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Establishments({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await getSessionContext();
  const organization = session ? customerOrganization(session) : undefined;
  if (!session || !organization) return null; // le layout a déjà redirigé
  if (!organization.permissions.includes("establishment.read"))
    return <p className="text-muted-foreground">Votre rôle ne donne pas accès aux établissements.</p>;

  const archived = first((await searchParams).archives) === "1";
  const list = await fetchEstablishments(session.accessToken, organization.id, archived);
  if (!list) return null; // session perdue : proxy.ts redirige à la prochaine navigation
  const canCreate = organization.permissions.includes("establishment.create");

  return (
    <div className="flex flex-col gap-6">
      {canCreate ? (
        <Link href="/etablissements/nouveau" className={buttonVariants({ size: "touch", className: "w-full sm:w-auto sm:self-start" })}>
          <Plus aria-hidden="true" data-icon="inline-start" />
          Ajouter un établissement
        </Link>
      ) : null}
      {list.items.length === 0 ? (
        <p className="border-y border-border py-8 text-muted-foreground">Aucun établissement.</p>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {list.items.map((item) => (
            <li key={item.id}>
              <Link
                href={`/etablissements/${encodeURIComponent(item.id)}`}
                className="flex items-center justify-between gap-3 rounded-md py-4 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
              >
                <span className={cn("min-w-0", item.archived_at && "text-muted-foreground")}>
                  <span className="block font-medium">{item.name}</span>
                  <span className="block text-sm text-muted-foreground">
                    {item.address_line1}, {item.postal_code} {item.city}
                    {item.archived_at ? " · Archivé" : ""}
                  </span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Link
        href={archived ? "/etablissements" : "/etablissements?archives=1"}
        className="inline-flex min-h-11 items-center self-start rounded-md text-sm font-medium underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {archived ? "Masquer les archivés" : "Afficher les archivés"}
      </Link>
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-3">
      <div className="h-12 w-56 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
      <div className="h-16 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function EstablishmentsPage({ searchParams }: PageProps<"/etablissements">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Établissements</h1>
        <div className="mt-8">
          <Suspense fallback={<ListSkeleton />}>
            <Establishments searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
