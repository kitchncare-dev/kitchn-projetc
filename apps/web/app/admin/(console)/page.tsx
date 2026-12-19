import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ChevronRight } from "lucide-react";

import { can, type PlatformAccess } from "@/lib/admin/platform";
import { apiFetch } from "@/lib/api/server";
import { getSessionContext } from "@/lib/session/context";
import { Panel } from "@/components/ui/panel";

// A03 : accueil de l'administration (docs/web/pages-admin.md) : rubriques permises et dossiers techniciens à
// instruire. Les rubriques arrivent page par page ; tant qu'elles ne sont pas faites, elles sont listées sans lien.

export const metadata: Metadata = { title: "Administration" };

const SECTIONS: { label: string; permission: string; href?: string }[] = [
  { label: "Indicateurs", permission: "admin:analytics.read", href: "/admin/indicateurs" },
  { label: "Utilisateurs", permission: "admin:user.read", href: "/admin/utilisateurs" },
  { label: "Organisations", permission: "admin:organization.read", href: "/admin/organisations" },
  { label: "Techniciens", permission: "admin:technician.read", href: "/admin/techniciens" },
  { label: "Catalogue", permission: "admin:catalog.manage", href: "/admin/catalogue" },
  { label: "Frais de déplacement", permission: "admin:pricing.manage", href: "/admin/tarifs" },
  { label: "Diffusion", permission: "admin:dispatch.manage", href: "/admin/diffusion" },
  { label: "Délais des devis", permission: "admin:quote.manage", href: "/admin/devis" },
  { label: "Avis signalés", permission: "admin:review.moderate", href: "/admin/avis" },
  { label: "Messages de contact", permission: "admin:contact.read", href: "/admin/contact" },
  { label: "Rôles", permission: "admin:role.read", href: "/admin/roles" },
  { label: "Journal", permission: "admin:audit.read", href: "/admin/journal" },
  { label: "Apparence", permission: "admin:appearance.manage", href: "/admin/apparence" },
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
        dossiers === 0 ? (
          <p className="text-lg">Aucun dossier technicien à instruire.</p>
        ) : (
          <Link href="/admin/techniciens" className="self-start text-lg font-medium underline underline-offset-4">
            {`${dossiers} dossier${dossiers > 1 ? "s" : ""} technicien${dossiers > 1 ? "s" : ""} à instruire`}
          </Link>
        )
      ) : null}
      <Panel id="sections-title" title="Rubriques">
        {sections.length === 0 ? (
          <p className="text-muted-foreground">Votre rôle ne donne accès à aucune rubrique.</p>
        ) : (
          <ul className="divide-y divide-border border-y border-border">
            {sections.map((section) => (
              <li key={section.label}>
                {section.href ? (
                  <Link
                    href={section.href}
                    className="flex min-h-12 items-center justify-between gap-3 py-3 font-medium hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none sm:px-2"
                  >
                    {section.label}
                    <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
                  </Link>
                ) : (
                  <span className="flex min-h-12 items-center justify-between gap-3 py-3 sm:px-2">
                    <span className="font-medium">{section.label}</span>
                    <span className="text-sm text-muted-foreground">Bientôt</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </Panel>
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
