import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { Suspense, type ReactNode } from "react";

import { Fronton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { RowLink, RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { Lamp } from "@/components/ui/status";
import { fetchContactMessages } from "@/lib/admin/contact-messages-server";
import { can } from "@/lib/admin/platform";
import { fetchReviewReports } from "@/lib/admin/review-reports-server";
import { ADMIN_SECTIONS, groupSections } from "@/lib/admin/sections";
import { STRUCTURE_LABEL } from "@/lib/admin/technicians";
import { fetchTechnicians } from "@/lib/admin/technicians-server";
import { getSessionContext } from "@/lib/session/context";

// A03 : accueil de l'administration (docs/web/pages-admin.md) : ce qui attend une décision, selon les permissions. Sur
// téléphone, c'est aussi le menu des rubriques ; sur ordinateur, la colonne de gauche le remplace.

export const metadata: Metadata = { title: "Administration" };

const dateFormat = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const day = (iso: string) => dateFormat.format(new Date(iso));
/** Lignes montrées par file, sur ordinateur. */
const SHOWN = 5;

/** Une file indisponible n'empêche pas d'afficher les autres. */
async function orNull<T>(load: Promise<T | null | undefined> | false): Promise<T | null> {
  try {
    return (await load) || null;
  } catch {
    return null;
  }
}

/** File d'attente : une ligne avec son nombre sur téléphone ; ses premiers éléments en plus sur ordinateur. */
function Queue({ title, count, empty, href, children }: { title: string; count: number; empty: string; href: string; children: ReactNode }) {
  return (
    <section className="flex flex-col border-b border-border lg:gap-3 lg:border-0">
      <h2>
        <Link
          href={href}
          className="group/queue -mx-4 flex min-h-16 items-center gap-3 px-4 hover:bg-muted sm:mx-0 lg:min-h-11 lg:px-0 lg:hover:bg-transparent"
        >
          <Lamp tone={count > 0 ? "todo" : "off"} className="size-4" />
          <span className="flex-1 font-heading text-lg font-bold lg:flex-none lg:text-xl lg:group-hover/queue:underline lg:group-hover/queue:underline-offset-4">
            {title}
          </span>
          <span className="font-heading text-2xl font-bold tabular-nums">{count}</span>
          <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground lg:ml-auto" />
        </Link>
      </h2>
      <div className="hidden lg:block">
        {count > 0 ? <RowList>{children}</RowList> : <p className="border-y border-border py-4 text-muted-foreground">{empty}</p>}
      </div>
    </section>
  );
}

async function HomeView() {
  const session = await getSessionContext();
  if (!session) return null; // le layout a déjà répondu 404
  const { accessToken, platform } = session;
  const groups = groupSections(ADMIN_SECTIONS.filter((section) => can(platform, section.permission)));
  const [dossiers, messages, reports] = await Promise.all([
    orNull(can(platform, "admin:technician.read") && fetchTechnicians(accessToken, { status: "SUBMITTED", q: null, page: 1 })),
    orNull(can(platform, "admin:contact.read") && fetchContactMessages(accessToken, "OPEN", 1)),
    orNull(can(platform, "admin:review.moderate") && fetchReviewReports(accessToken, "OPEN", 1)),
  ]);

  if (groups.length === 0) return <Notice tone="plain">Votre rôle ne donne accès à aucune rubrique.</Notice>;

  return (
    <>
      <div className="-mt-6 grid sm:-mt-0 sm:border-t sm:border-border lg:grid-cols-2 lg:gap-x-14 lg:gap-y-10 lg:border-0">
        {dossiers ? (
          <div className="lg:col-span-2">
            <Queue title="Dossiers à instruire" count={dossiers.total} empty="Aucun dossier technicien à instruire." href="/admin/techniciens">
              {dossiers.items.slice(0, SHOWN).map((item) => (
                <li key={item.id}>
                  <RowLink href={`/admin/techniciens/${item.id}`} trail={item.submitted_at ? `Envoyé le ${day(item.submitted_at)}` : null}>
                    <RowTitle>{item.legal_name}</RowTitle>
                    <RowMeta>
                      {item.user.first_name} {item.user.last_name} · {STRUCTURE_LABEL[item.technician_structure] ?? item.technician_structure}
                    </RowMeta>
                  </RowLink>
                </li>
              ))}
            </Queue>
          </div>
        ) : null}
        {messages ? (
          <Queue title="Messages de contact" count={messages.open_count} empty="Aucun message à traiter." href="/admin/contact">
            {messages.items.slice(0, SHOWN).map((item) => (
              <li key={item.id}>
                <RowLink href="/admin/contact" trail={day(item.created_at)}>
                  <RowTitle>{item.subject}</RowTitle>
                  <RowMeta>{item.name}</RowMeta>
                </RowLink>
              </li>
            ))}
          </Queue>
        ) : null}
        {reports ? (
          <Queue title="Avis signalés" count={reports.total} empty="Aucun signalement à traiter." href="/admin/avis">
            {reports.items.slice(0, SHOWN).map((item) => (
              <li key={item.id}>
                <RowLink href="/admin/avis" trail={day(item.reported_at)}>
                  <RowTitle className="line-clamp-2">{item.comment ?? "Avis sans commentaire"}</RowTitle>
                  <RowMeta>{item.reason ?? "Motif non précisé"}</RowMeta>
                </RowLink>
              </li>
            ))}
          </Queue>
        ) : null}
      </div>

      <nav aria-label="Rubriques" className="flex flex-col gap-8 lg:hidden">
        {groups.map(({ group, items }) => (
          <div key={group} className="flex flex-col gap-3">
            <h2 id={`menu-${group}`} className="text-xl font-bold">
              {group}
            </h2>
            <RowList aria-labelledby={`menu-${group}`}>
              {items.map(({ href, label }) => (
                <li key={href}>
                  <RowLink href={href} className="min-h-13 py-2.5">
                    <RowTitle className="font-medium">{label}</RowTitle>
                  </RowLink>
                </li>
              ))}
            </RowList>
          </div>
        ))}
      </nav>
    </>
  );
}

export default function AdminHomePage() {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Fronton title="À traiter" />
      <PageBody>
        <Suspense fallback={<RowsSkeleton rows={6} />}>
          <HomeView />
        </Suspense>
      </PageBody>
    </main>
  );
}
