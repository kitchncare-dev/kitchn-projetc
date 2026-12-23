import { Suspense, type ReactNode } from "react";

import { PlatformGate } from "@/lib/admin/guard";
import { dateTimeFormat } from "@/lib/quote";

// Gabarit des pages de paramètres versionnés (A41, A42) : titre, version en vigueur, formulaire.

export function SettingsPage({ title, permission, children }: { title: string; permission: string; children: ReactNode }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense fallback={<div aria-hidden="true" className="h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission={permission}>
            <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
            <div className="mt-8">
              <Suspense fallback={<div aria-hidden="true" className="h-96 animate-pulse rounded-md bg-muted" />}>{children}</Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}

export function VersionHeader({ version, createdAt }: { version: number; createdAt: string }) {
  return (
    <section aria-labelledby="version" className="flex flex-col gap-2">
      <h2 id="version" className="text-lg font-semibold">
        Version {version}
      </h2>
      <p className="text-muted-foreground">En vigueur depuis le {dateTimeFormat.format(new Date(createdAt))}.</p>
    </section>
  );
}
