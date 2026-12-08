import type { Metadata } from "next";
import { Suspense } from "react";

import { can, type PlatformAccess } from "@/lib/admin/platform";
import { apiFetch } from "@/lib/api/server";
import { getSessionContext } from "@/lib/session/context";

// A03 : accueil de l'administration (docs/web/pages-admin.md) : rubriques permises et dossiers techniciens à
// instruire. Les rubriques arrivent page par page ; tant qu'elles ne sont pas faites, elles sont listées sans lien.

export const metadata: Metadata = { title: "Administration" };

const SECTIONS: { label: string; permission: string }[] = [
  { label: "Utilisateurs", permission: "admin:user.read" },
  { label: "Organisations", permission: "admin:organization.read" },
  { label: "Techniciens", permission: "admin:technician.read" },
  { label: "Catalogue", permission: "admin:catalog.manage" },
  { label: "Frais de déplacement", permission: "admin:pricing.manage" },
  { label: "Diffusion", permission: "admin:dispatch.manage" },
  { label: "Délais des devis", permission: "admin:quote.manage" },
  { label: "Rôles", permission: "admin:role.read" },
  { label: "Journal", permission: "admin:audit.read" },
];

/** Dossiers techniciens envoyés, pas encore pris en charge ; `null` si indisponible. */
async function submittedDossiers(accessToken: string): Promise<number | null> {
  try {
    const response = await apiFetch("/v1/admin/technician-profiles?status=SUBMITTED&limit=1", { accessToken });
    if (!response.ok) return null;
    return ((await response.json()) as { total: number }).total;
  } catch {
    return null;
  }
}

async function HomeView() {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà répondu 404
  const access: PlatformAccess = session.platform;
  const sections = SECTIONS.filter((section) => can(access, section.permission));
  const dossiers = can(access, "admin:technician.read") ? await submittedDossiers(session.accessToken) : null;

  return (
    <div className="flex flex-col gap-8">
      {dossiers !== null ? (
        <p className="text-lg">
          {dossiers === 0
            ? "Aucun dossier technicien à instruire."
            : `${dossiers} dossier${dossiers > 1 ? "s" : ""} technicien${dossiers > 1 ? "s" : ""} à instruire.`}
        </p>
      ) : null}
      <section aria-labelledby="sections-title" className="flex flex-col gap-4">
        <h2 id="sections-title" className="text-xl font-semibold">
          Rubriques
        </h2>
        {sections.length === 0 ? (
          <p className="text-muted-foreground">Votre rôle ne donne accès à aucune rubrique.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {sections.map((section) => (
              <li key={section.permission} className="flex min-h-12 items-center justify-between gap-3 py-3">
                <span className="font-medium">{section.label}</span>
                <span className="text-sm text-muted-foreground">Bientôt</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

export default function AdminHomePage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Administration</h1>
        <div className="mt-8">
          <Suspense
            fallback={
              <div aria-hidden="true" className="flex flex-col gap-4">
                <div className="h-6 w-2/3 animate-pulse rounded-md bg-muted" />
                <div className="h-64 animate-pulse rounded-md bg-muted" />
              </div>
            }
          >
            <HomeView />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
