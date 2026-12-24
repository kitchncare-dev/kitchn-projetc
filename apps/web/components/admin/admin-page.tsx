import { Suspense, type ReactNode } from "react";

import { AdminBack } from "@/components/admin/admin-nav";
import { Fronton, FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { PlatformGate } from "@/lib/admin/guard";

// Gabarit des pages de la console : rien de la page, titre compris, n'est rendu sans `permission` ; puis le fronton,
// déjà le bon, pendant que les données arrivent.

export function AdminPage({
  title,
  permission,
  tabs = false,
  fallback,
  children,
}: {
  title: string;
  permission: string;
  /** La page aura des onglets : leur place est gardée. */
  tabs?: boolean;
  fallback?: ReactNode;
  /** Rend son propre `Fronton` (avec `back={<AdminBack />}`) et son `PageBody`. */
  children: ReactNode;
}) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<FrontonSkeleton />}>
        <PlatformGate permission={permission}>
          <Suspense
            fallback={
              <>
                <Fronton back={<AdminBack top={tabs} />} title={title} tabs={tabs ? <div aria-hidden="true" className="h-11" /> : undefined} />
                <PageBody>{fallback ?? <RowsSkeleton />}</PageBody>
              </>
            }
          >
            {children}
          </Suspense>
        </PlatformGate>
      </Suspense>
    </main>
  );
}

/** Fiche dont le titre dépend des données : la vue vérifie elle-même la permission (`requirePlatform`). */
export function AdminRecord({ children }: { children: ReactNode }) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense
        fallback={
          <>
            <FrontonSkeleton />
            <PageBody>
              <RowsSkeleton />
            </PageBody>
          </>
        }
      >
        {children}
      </Suspense>
    </main>
  );
}
