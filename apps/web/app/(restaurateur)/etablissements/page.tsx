import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Plus, Store } from "lucide-react";

import { buttonVariants } from "@/components/ui/button-variants";
import { CardLink, CardList, CardMeta, CardTitle } from "@/components/ui/card-list";
import { StatusPill } from "@/components/ui/status-pill";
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
        <CardList className="sm:grid sm:grid-cols-2">
          {list.items.map((item) => (
            <li key={item.id}>
              <CardLink href={`/etablissements/${encodeURIComponent(item.id)}`} className={cn("h-full", item.archived_at && "border-dashed bg-transparent")}>
                <div className="flex items-start gap-3">
                  <span aria-hidden="true" className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted">
                    <Store className="size-5" />
                  </span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <CardTitle className={cn(item.archived_at && "text-muted-foreground")}>{item.name}</CardTitle>
                    <CardMeta>
                      {[item.address_line1, [item.postal_code, item.city].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
                    </CardMeta>
                    {item.archived_at ? <StatusPill className="mt-1">Archivé</StatusPill> : null}
                  </span>
                </div>
              </CardLink>
            </li>
          ))}
        </CardList>
      )}
      <Link
        href={archived ? "/etablissements" : "/etablissements?archives=1"}
        className={buttonVariants({ variant: "ghost", size: "touch", className: "-ml-4 self-start px-4 text-sm" })}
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
      <div className="h-20 animate-pulse rounded-xl bg-muted" />
      <div className="h-20 animate-pulse rounded-xl bg-muted" />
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
