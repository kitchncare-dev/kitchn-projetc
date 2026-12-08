import type { Metadata } from "next";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { FEE_ZONE_LABEL } from "@/lib/admin/catalog";
import { fetchTravelFees } from "@/lib/admin/catalog-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { dateTimeFormat } from "@/lib/quote";

import { FeeForm } from "./fee-form";

// A40 : frais de déplacement (docs/web/pages-admin.md, F13 B). Lecture de la version en vigueur, puis nouvelle version.

export const metadata: Metadata = { title: "Frais de déplacement" };

async function FeesView() {
  const session = await requirePlatform("admin:pricing.manage");
  const current = await fetchTravelFees(session.accessToken);
  if (!current) return <p className="text-muted-foreground">Frais de déplacement indisponibles. Rechargez la page dans un instant.</p>;
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="version" className="flex flex-col gap-2">
        <h2 id="version" className="text-lg font-semibold">
          Version {current.version}
        </h2>
        <p className="text-muted-foreground">En vigueur depuis le {dateTimeFormat.format(new Date(current.created_at))}.</p>
        <dl className="mt-2 flex flex-col divide-y divide-border border-y border-border">
          {Object.entries(current.zones).map(([zone, departments]) => (
            <div key={zone} className="flex justify-between gap-4 py-2">
              <dt>{FEE_ZONE_LABEL[zone] ?? zone}</dt>
              <dd className="text-muted-foreground">Départements {departments.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </section>
      <FeeForm key={current.version} current={current} />
    </div>
  );
}

export default function FeesPage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:pricing.manage">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Frais de déplacement</h1>
            <div className="mt-8">
              <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-md bg-muted" />}>
                <FeesView />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
