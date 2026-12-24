import type { Metadata } from "next";
import Link from "next/link";
import { ChevronDown, X } from "lucide-react";

import { AdminBack } from "@/components/admin/admin-nav";
import { AdminPage } from "@/components/admin/admin-page";
import { Pager } from "@/components/admin/list-controls";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { controlClass } from "@/components/ui/control";
import { EmptyState } from "@/components/ui/empty-state";
import { TextField } from "@/components/ui/field";
import { chipClass } from "@/components/ui/filter-chips";
import { Fronton, PageBody } from "@/components/ui/fronton";
import { Notice } from "@/components/ui/notice";
import { AUDIT_ACTION_LABEL, AUDIT_RESOURCE_LABEL, type AuditLog, auditActionLabel, auditResourceLabel } from "@/lib/admin/audit";
import { AUDIT_PAGE_SIZE, type AuditFilter, fetchAuditLogs } from "@/lib/admin/audit-server";
import { requirePlatform } from "@/lib/admin/guard";
import { can, type PlatformAccess } from "@/lib/admin/platform";
import { cn } from "@/lib/utils";

// A15 : journal d'audit (docs/web/pages-admin.md, F05), lecture seule. Filtres dans l'adresse : `?action=`,
// `?ressource=`, `?cible=` (identifiant de la ressource), `?auteur=`, `?organisation=`, `?du=` et `?au=`
// (jours, heure de Paris, bornes incluses), `?page=`. Les fiches A11 et A13 y renvoient.

export const metadata: Metadata = { title: "Journal" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
const TARGET = /^[A-Za-z0-9_-]{1,100}$/;
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "medium", timeZone: "Europe/Paris" });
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

const linkClass = "inline-flex min-h-11 items-center text-sm text-anchor";

/** Une entrée du registre : quand, quoi, et à droite les moyens de creuser. */
function Entry({ log, params, access }: { log: AuditLog; params: Params; access: PlatformAccess }) {
  const target = log.resource_id ? resourceHref(log.resource_type, log.resource_id, access) : null;
  const actor = log.actor_user_id && can(access, "admin:user.read") ? `/admin/utilisateurs/${log.actor_user_id}` : null;
  const hasDetails = log.before !== null || log.after !== null || log.request_id;
  return (
    <li className="grid gap-x-8 gap-y-0.5 px-4 pt-3.5 pb-2 sm:px-3 lg:grid-cols-[10rem_minmax(0,1fr)]">
      <time dateTime={log.created_at} className="text-sm text-muted-foreground tabular-nums lg:pt-0.5">
        {dateTimeFormat.format(new Date(log.created_at))}
      </time>
      <div className="flex min-w-0 flex-col gap-0.5">
        <p>
          <span className="font-semibold">{auditActionLabel(log.action)}</span>
          <span className="text-sm text-muted-foreground">
            {" · "}
            {auditResourceLabel(log.resource_type)}
            {log.actor_user_id ? null : " · sans auteur connecté"}
          </span>
        </p>
        {log.reason ? <p className="text-sm">Motif : {log.reason}</p> : null}
      </div>
      <div className="flex flex-wrap gap-x-5 lg:col-start-2">
        {target ? (
          <Link href={target} className={linkClass}>
            Fiche
          </Link>
        ) : null}
        {actor ? (
          <Link href={actor} className={linkClass}>
            Auteur
          </Link>
        ) : null}
        {log.actor_user_id && params.auteur !== log.actor_user_id ? (
          <Link href={href({ ...params, auteur: log.actor_user_id })} className={linkClass}>
            Même auteur
          </Link>
        ) : null}
        {log.resource_id && params.cible !== log.resource_id ? (
          <Link href={href({ ...params, ressource: log.resource_type, cible: log.resource_id })} className={linkClass}>
            Même ressource
          </Link>
        ) : null}
        {hasDetails ? (
          <details className="group/details min-w-0 open:basis-full">
            <summary className="inline-flex min-h-11 cursor-pointer list-none items-center gap-1.5 text-sm font-medium [&::-webkit-details-marker]:hidden">
              <ChevronDown aria-hidden="true" className="size-4 transition-transform group-open/details:rotate-180" />
              Avant et après
            </summary>
            <div className="grid gap-4 pt-1 pb-2 md:grid-cols-2">
              <Json label="Avant" value={log.before} />
              <Json label="Après" value={log.after} />
              {log.request_id ? <p className="text-sm break-all text-muted-foreground md:col-span-2">Requête : {log.request_id}</p> : null}
            </div>
          </details>
        ) : null}
      </div>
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
    <>
      <Fronton
        back={<AdminBack />}
        title="Journal"
        meta={result ? `${result.total} entrée${result.total > 1 ? "s" : ""}${filtered ? " pour ces filtres" : ""}` : undefined}
      />
      <PageBody className="gap-6">
        <form action="/admin/journal" className="grid grid-cols-2 gap-x-3 gap-y-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_11rem_11rem_auto] lg:items-end">
          {(["cible", "auteur", "organisation"] as const).map((name) =>
            params[name] ? <input key={name} type="hidden" name={name} value={params[name]} /> : null,
          )}
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor="journal-action" className="text-sm font-medium">
              Action
            </label>
            <select id="journal-action" name="action" defaultValue={params.action} className={cn(controlClass, "cursor-pointer px-3")}>
              <option value="">Toutes</option>
              {Object.entries(AUDIT_ACTION_LABEL).map(([code, label]) => (
                <option key={code} value={code}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <label htmlFor="journal-resource" className="text-sm font-medium">
              Ressource
            </label>
            <select id="journal-resource" name="ressource" defaultValue={params.ressource} className={cn(controlClass, "cursor-pointer px-3")}>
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
          <Button type="submit" variant="secondary" size="touch" className="col-span-2 sm:justify-self-start lg:col-span-1">
            Filtrer
          </Button>
        </form>

        {filtered ? (
          <ul className="flex flex-wrap gap-3" aria-label="Filtres en cours">
            {pinned.map((item) => (
              <li key={item.label}>
                <Link href={href(item.without)} aria-label={`Retirer le filtre : ${item.label}`} className={chipClass(true)}>
                  {item.label}
                  <X aria-hidden="true" className="size-4" />
                </Link>
              </li>
            ))}
            <li>
              <Link href="/admin/journal" className={buttonVariants({ variant: "ghost" })}>
                Tout afficher
              </Link>
            </li>
          </ul>
        ) : null}

        {result === undefined ? (
          <Notice tone="warning">Ces filtres ne sont pas acceptés. Retirez-les pour revoir tout le journal.</Notice>
        ) : !result ? null : result.items.length === 0 ? (
          <EmptyState title={filtered ? "Aucune entrée pour ces filtres" : "Le journal est vide"}>
            {filtered ? "Élargissez les dates ou retirez un filtre." : "Chaque décision prise dans l’administration s’inscrit ici."}
          </EmptyState>
        ) : (
          <>
            <ol className="-mx-4 divide-y divide-border border-y border-border sm:mx-0">
              {result.items.map((log) => (
                <Entry key={log.id} log={log} params={params} access={session.platform} />
              ))}
            </ol>
            <Pager page={page} pages={Math.ceil(result.total / AUDIT_PAGE_SIZE)} href={(target) => href(params, target)} />
          </>
        )}
      </PageBody>
    </>
  );
}

export default function JournalPage({ searchParams }: PageProps<"/admin/journal">) {
  return (
    <AdminPage title="Journal" permission="admin:audit.read">
      <JournalView searchParams={searchParams} />
    </AdminPage>
  );
}
