import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { AdminBackLink } from "@/components/admin/back-link";
import { Pager } from "@/components/admin/list-controls";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { TextField } from "@/components/ui/field";
import { AUDIT_ACTION_LABEL, AUDIT_RESOURCE_LABEL, type AuditLog, auditActionLabel, auditResourceLabel } from "@/lib/admin/audit";
import { AUDIT_PAGE_SIZE, type AuditFilter, fetchAuditLogs } from "@/lib/admin/audit-server";
import { PlatformGate, requirePlatform } from "@/lib/admin/guard";
import { can, type PlatformAccess } from "@/lib/admin/platform";

// A15 : journal d'audit (docs/web/pages-admin.md, F05), lecture seule. Filtres dans l'adresse : `?action=`,
// `?ressource=`, `?cible=` (identifiant de la ressource), `?auteur=`, `?organisation=`, `?du=` et `?au=`
// (jours, heure de Paris, bornes incluses), `?page=`. Les fiches A11 et A13 y renvoient.

export const metadata: Metadata = { title: "Journal" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TARGET = /^[A-Za-z0-9_-]{1,100}$/;
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "medium", timeZone: "Europe/Paris" });
const selectClass =
  "block h-12 w-full min-w-0 cursor-pointer rounded-full border border-input bg-card px-5 text-base text-foreground outline-none transition-[border-color,box-shadow] duration-200 hover:border-foreground/60 focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20";
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Minuit, heure de Paris, du jour `day` (AAAA-MM-JJ), décalé de `plusDays` jours, en ISO. */
function parisMidnight(day: string, plusDays = 0) {
  const utc = new Date(`${day}T00:00:00Z`);
  utc.setUTCDate(utc.getUTCDate() + plusDays);
  const offset = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", timeZoneName: "longOffset" })
    .formatToParts(utc)
    .find((part) => part.type === "timeZoneName")?.value.replace("GMT", "");
  return new Date(`${utc.toISOString().slice(0, 10)}T00:00:00${offset || "+00:00"}`).toISOString();
}

type Params = { action: string; ressource: string; cible: string; auteur: string; organisation: string; du: string; au: string };

function href(params: Params, page = 1) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) search.set(key, value);
  if (page > 1) search.set("page", String(page));
  const query = search.toString();
  return `/admin/journal${query ? `?${query}` : ""}`;
}

/** Lien vers la fiche d'une ressource, si elle existe dans l'administration et que la permission le permet. */
function resourceHref(type: string, id: string, access: PlatformAccess) {
  if (type === "user" && can(access, "admin:user.read")) return `/admin/utilisateurs/${id}`;
  if (type === "organization" && can(access, "admin:organization.read")) return `/admin/organisations/${id}`;
  if (type === "technician_profile" && can(access, "admin:technician.read")) return `/admin/techniciens/${id}`;
  return null;
}

function Json({ label, value }: { label: string; value: unknown }) {
  if (value === null || value === undefined) return null;
  return (
    <div className="flex flex-col gap-1">
      <span className="text-sm text-muted-foreground">{label}</span>
      <pre className="overflow-x-auto rounded-md bg-muted p-3 text-sm whitespace-pre-wrap break-all">{JSON.stringify(value, null, 2)}</pre>
    </div>
  );
}

function Entry({ log, params, access }: { log: AuditLog; params: Params; access: PlatformAccess }) {
  const target = log.resource_id ? resourceHref(log.resource_type, log.resource_id, access) : null;
  const actor = log.actor_user_id && can(access, "admin:user.read") ? `/admin/utilisateurs/${log.actor_user_id}` : null;
  const hasDetails = log.before !== null || log.after !== null || log.request_id;
  return (
    <li className="flex flex-col gap-2 py-4">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
        <span className="font-medium">{auditActionLabel(log.action)}</span>
        <span className="shrink-0 text-sm text-muted-foreground">{dateTimeFormat.format(new Date(log.created_at))}</span>
      </div>
      <p className="text-sm text-muted-foreground">
        {auditResourceLabel(log.resource_type)}
        {target ? (
          <>
            {" · "}
            <Link href={target} className="underline underline-offset-4">
              voir la fiche
            </Link>
          </>
        ) : null}
        {" · "}
        {log.actor_user_id ? (
          actor ? (
            <Link href={actor} className="underline underline-offset-4">
              voir l’auteur
            </Link>
          ) : (
            "par un compte"
          )
        ) : (
          "sans auteur connecté"
        )}
      </p>
      {log.reason ? <p className="text-sm">Motif : {log.reason}</p> : null}
      <div className="flex flex-wrap gap-x-4 text-sm">
        {log.actor_user_id && params.auteur !== log.actor_user_id ? (
          <Link href={href({ ...params, auteur: log.actor_user_id })} className="inline-flex min-h-11 items-center font-medium underline underline-offset-4">
            Même auteur
          </Link>
        ) : null}
        {log.resource_id && params.cible !== log.resource_id ? (
          <Link
            href={href({ ...params, ressource: log.resource_type, cible: log.resource_id })}
            className="inline-flex min-h-11 items-center font-medium underline underline-offset-4"
          >
            Même ressource
          </Link>
        ) : null}
      </div>
      {hasDetails ? (
        <details>
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-sm font-medium underline underline-offset-4">Détails</summary>
          <div className="mt-2 flex flex-col gap-3">
            <Json label="Avant" value={log.before} />
            <Json label="Après" value={log.after} />
            {log.request_id ? <p className="text-sm text-muted-foreground">Requête : {log.request_id}</p> : null}
          </div>
        </details>
      ) : null}
    </li>
  );
}

async function JournalView({ searchParams }: { searchParams: PageProps<"/admin/journal">["searchParams"] }) {
  const session = await requirePlatform("admin:audit.read");
  const raw = await searchParams;
  const keep = (name: string, valid: (value: string) => boolean) => {
    const value = (first(raw[name]) ?? "").trim();
    return value && valid(value) ? value : "";
  };
  const params: Params = {
    action: keep("action", (value) => /^[a-z_]+\.[a-z_]+$/.test(value) && value.length <= 100),
    ressource: keep("ressource", (value) => /^[a-z_]{1,50}$/.test(value)),
    cible: keep("cible", (value) => TARGET.test(value)),
    auteur: keep("auteur", (value) => UUID.test(value)),
    organisation: keep("organisation", (value) => UUID.test(value)),
    du: keep("du", (value) => DAY.test(value) && !Number.isNaN(Date.parse(value))),
    au: keep("au", (value) => DAY.test(value) && !Number.isNaN(Date.parse(value))),
  };
  const page = Math.max(1, Number.parseInt(first(raw.page) ?? "1", 10) || 1);
  const filter: AuditFilter = {
    action: params.action || null,
    resource_type: params.ressource || null,
    resource_id: params.cible || null,
    actor_user_id: params.auteur || null,
    organization_id: params.organisation || null,
    from: params.du ? parisMidnight(params.du) : null,
    to: params.au ? parisMidnight(params.au, 1) : null,
    page,
  };
  const result = await fetchAuditLogs(session.accessToken, filter);
  const filtered = Object.values(params).some(Boolean);
  const pinned = [
    params.cible ? { label: "Une ressource précise", without: { ...params, cible: "" } } : null,
    params.auteur ? { label: "Un auteur", without: { ...params, auteur: "" } } : null,
    params.organisation ? { label: "Une organisation", without: { ...params, organisation: "" } } : null,
  ].filter((item) => item !== null);

  return (
    <div className="flex flex-col gap-6">
      <form action="/admin/journal" className="flex flex-col gap-4">
        {(["cible", "auteur", "organisation"] as const).map((name) =>
          params[name] ? <input key={name} type="hidden" name={name} value={params[name]} /> : null,
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2">
            <label htmlFor="journal-action" className="text-sm font-medium">
              Action
            </label>
            <select id="journal-action" name="action" defaultValue={params.action} className={selectClass}>
              <option value="">Toutes</option>
              {Object.entries(AUDIT_ACTION_LABEL).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="journal-resource" className="text-sm font-medium">
              Ressource
            </label>
            <select id="journal-resource" name="ressource" defaultValue={params.ressource} className={selectClass}>
              <option value="">Toutes</option>
              {Object.entries(AUDIT_RESOURCE_LABEL).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <TextField label="Du" name="du" type="date" defaultValue={params.du} />
          <TextField label="Au" name="au" type="date" defaultValue={params.au} />
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" variant="outline" size="touch">
            Filtrer
          </Button>
          {filtered ? (
            <Link href="/admin/journal" className={buttonVariants({ variant: "ghost", size: "touch" })}>
              Tout afficher
            </Link>
          ) : null}
        </div>
      </form>

      {pinned.length > 0 ? (
        <ul className="flex flex-wrap gap-2" aria-label="Filtres venus d’une fiche">
          {pinned.map((item) => (
            <li key={item.label}>
              <Link href={href(item.without)} className={buttonVariants({ variant: "outline", size: "lg", className: "min-h-11 px-3" })}>
                {item.label} · retirer
              </Link>
            </li>
          ))}
        </ul>
      ) : null}

      {result === undefined ? (
        <p className="text-muted-foreground">Ces filtres ne sont pas acceptés. Retirez-les pour revoir tout le journal.</p>
      ) : !result ? null : result.items.length === 0 ? (
        <p className="text-muted-foreground">{filtered ? "Aucune entrée pour ces filtres." : "Le journal est vide."}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {result.total} entrée{result.total > 1 ? "s" : ""}.
          </p>
          <ol className="divide-y divide-border border-y border-border">
            {result.items.map((log) => (
              <Entry key={log.id} log={log} params={params} access={session.platform} />
            ))}
          </ol>
          <Pager page={page} pages={Math.max(1, Math.ceil(result.total / AUDIT_PAGE_SIZE))} href={(target) => href(params, target)} />
        </>
      )}
    </div>
  );
}

export default function JournalPage({ searchParams }: PageProps<"/admin/journal">) {
  return (
    <main id="contenu" className="flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-12">
      <div className="mx-auto w-full max-w-3xl">
        <AdminBackLink href="/admin">Administration</AdminBackLink>
        <Suspense fallback={<div aria-hidden="true" className="mt-2 h-9 w-1/2 animate-pulse rounded-md bg-muted" />}>
          <PlatformGate permission="admin:audit.read">
            <h1 className="mt-2 text-3xl font-semibold tracking-tight">Journal</h1>
            <div className="mt-8">
              <Suspense
                fallback={
                  <div aria-hidden="true" className="flex flex-col gap-6">
                    <div className="h-32 animate-pulse rounded-md bg-muted" />
                    <div className="h-96 animate-pulse rounded-md bg-muted" />
                  </div>
                }
              >
                <JournalView searchParams={searchParams} />
              </Suspense>
            </div>
          </PlatformGate>
        </Suspense>
      </div>
    </main>
  );
}
