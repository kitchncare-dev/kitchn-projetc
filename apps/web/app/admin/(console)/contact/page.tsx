import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { buttonVariants } from "@/components/ui/button-variants";
import { chipClass } from "@/components/ui/filter-chips";
import { CONTACT_MESSAGES_PAGE_SIZE } from "@/lib/admin/contact-messages";
import { fetchContactMessages } from "@/lib/admin/contact-messages-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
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
  if (!data) return <p className="text-muted-foreground">Liste indisponible. Rechargez la page dans un instant.</p>;
  const pages = Math.max(1, Math.ceil(data.total / CONTACT_MESSAGES_PAGE_SIZE));
  const base = status === "HANDLED" ? "/admin/contact?statut=traites" : "/admin/contact?";
  const filters = [
    { label: data.open_count > 0 ? `À traiter (${data.open_count})` : "À traiter", href: "/admin/contact", current: status === "OPEN" },
    { label: "Traités", href: "/admin/contact?statut=traites", current: status === "HANDLED" },
  ];

  return (
    <div className="flex flex-col gap-6">
      <nav aria-label="Filtrer les messages">
        <ul className="flex flex-wrap gap-2">
          {filters.map((filter) => (
            <li key={filter.href}>
              <Link href={filter.href} aria-current={filter.current ? "page" : undefined} className={chipClass(filter.current)}>
                {filter.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {data.items.length === 0 ? (
        <div className="border-y border-border py-8">
          <h2 className="text-xl font-semibold">{status === "OPEN" ? "Aucun message à traiter" : "Aucun message traité"}</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Les messages envoyés depuis la page « Nous contacter » du site arrivent ici.
          </p>
        </div>
      ) : (
        <ul className="divide-y divide-border border-y border-border">
          {data.items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 py-6">
              <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                <h2 className="text-lg font-semibold text-balance">{item.subject}</h2>
                <span className="shrink-0 text-sm text-muted-foreground tabular-nums">{dateFormat.format(new Date(item.created_at))}</span>
              </div>
              <p className="text-sm">
                <span className="font-medium">{item.name}</span>
                {" · "}
                <a href={`mailto:${item.email}?subject=${encodeURIComponent(`Re : ${item.subject}`)}`} className="text-primary underline underline-offset-4">
                  {item.email}
                </a>
              </p>
              <p className="max-w-prose whitespace-pre-line break-words">{item.message}</p>
              {item.handled_at ? (
                <p className="text-sm text-muted-foreground">Traité le {dateFormat.format(new Date(item.handled_at))}</p>
              ) : null}
              <MessageStatus messageId={item.id} handled={item.status === "HANDLED"} canManage={canManage} />
            </li>
          ))}
        </ul>
      )}
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link href={`${base}&page=${page - 1}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus récents
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link href={`${base}&page=${page + 1}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus anciens
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

export default function ContactMessagesPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <Suspense fallback={<div aria-hidden="true" className="h-16 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission={PERMISSION}>
            <h1 className="text-3xl font-semibold tracking-tight">Messages de contact</h1>
            <div className="mt-8">
              <Suspense fallback={<div aria-hidden="true" className="h-72 animate-pulse rounded-md bg-muted" />}>
                <Messages searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
