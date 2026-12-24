import type { Metadata } from "next";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { Pager } from "@/components/admin/list-controls";
import { EmptyState } from "@/components/ui/empty-state";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { Status } from "@/components/ui/status";
import { TabLinks } from "@/components/ui/tab-links";
import { CONTACT_MESSAGES_PAGE_SIZE } from "@/lib/admin/contact-messages";
import { fetchContactMessages } from "@/lib/admin/contact-messages-server";
import { requirePlatform } from "@/lib/admin/guard";
import { can } from "@/lib/admin/platform";

import { MessageStatus } from "./message-status";

// A55 : messages reçus par la page publique « Nous contacter » (docs/web/pages-admin.md). Lecture avec
// `admin:contact.read`, suivi (traité / à traiter) avec `admin:contact.manage`. On répond par e-mail, hors de l'application.

export const metadata: Metadata = { title: "Messages de contact" };

const PERMISSION = "admin:contact.read";

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

async function Messages({ searchParams }: { searchParams: SearchParams }) {
  const session = await requirePlatform(PERMISSION);
  const canManage = can(session.platform, "admin:contact.manage");
  const params = await searchParams;
  const status = first(params.statut) === "traites" ? "HANDLED" : "OPEN";
  const page = Math.max(1, Number.parseInt(first(params.page) ?? "1", 10) || 1);
  const data = await fetchContactMessages(session.accessToken, status, page);
  const fronton = (
    <Fronton
      back={<AdminBack />}
      title="Messages de contact"
      tabs={
        <TabLinks
          label="Messages par état"
          items={[
            { key: "open", label: "À traiter", href: "/admin/contact", current: status === "OPEN", count: data?.open_count || undefined },
            { key: "handled", label: "Traités", href: "/admin/contact?statut=traites", current: status === "HANDLED" },
          ]}
        />
      }
    />
  );
  if (!data)
    return (
      <>
        {fronton}
        <PageBody>
          <Notice tone="warning">Liste indisponible. Rechargez la page dans un instant.</Notice>
        </PageBody>
      </>
    );
  const base = status === "HANDLED" ? "/admin/contact?statut=traites" : "/admin/contact?";

  return (
    <>
      {fronton}
      <PageBody>
        {data.items.length === 0 ? (
          <EmptyState title={status === "OPEN" ? "Aucun message à traiter" : "Aucun message traité"}>
            Les messages envoyés depuis la page « Nous contacter » du site arrivent ici.
          </EmptyState>
        ) : (
          <ul className="flex flex-col divide-y divide-border border-b border-border">
            {data.items.map((item) => (
              // Une lettre : l'expéditeur et la date à gauche, le texte à droite.
              <li key={item.id} className="grid gap-4 py-7 first:pt-0 lg:grid-cols-[17rem_minmax(0,1fr)] lg:gap-10">
                <div className="flex min-w-0 flex-col gap-1 text-sm">
                  <span className="text-base font-semibold">{item.name}</span>
                  <a href={`mailto:${item.email}?subject=${encodeURIComponent(`Re : ${item.subject}`)}`} className="self-start break-all text-anchor">
                    {item.email}
                  </a>
                  <span className="text-muted-foreground tabular-nums">Reçu le {dateFormat.format(new Date(item.created_at))}</span>
                  {item.handled_at ? (
                    <Status tone="done" className="mt-1">
                      Traité le {dateFormat.format(new Date(item.handled_at))}
                    </Status>
                  ) : null}
                </div>
                <div className="flex min-w-0 flex-col gap-3">
                  <h2 className="text-xl font-bold">{item.subject}</h2>
                  <p className="max-w-prose break-words whitespace-pre-line">{item.message}</p>
                  <MessageStatus messageId={item.id} handled={item.status === "HANDLED"} canManage={canManage} />
                </div>
              </li>
            ))}
          </ul>
        )}
        <Pager
          page={page}
          pages={Math.ceil(data.total / CONTACT_MESSAGES_PAGE_SIZE)}
          href={(target) => `${base}&page=${target}`}
          previous="Plus récents"
          next="Plus anciens"
        />
      </PageBody>
    </>
  );
}

export default function ContactMessagesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <AdminPage title="Messages de contact" permission={PERMISSION} tabs>
      <Messages searchParams={searchParams} />
    </AdminPage>
  );
}
