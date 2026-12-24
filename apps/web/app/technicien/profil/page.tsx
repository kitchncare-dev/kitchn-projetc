import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { PackageSearch, Star, UserRound, Users, Wallet } from "lucide-react";

import { apiFetch } from "@/lib/api/server";
import { WEEKDAYS } from "@/lib/technician/coverage";
import { getCoverage, getTechnicianContext } from "@/lib/technician/context";
import { sellsSpareParts } from "@/lib/spare-parts/types";
import { managesTeam } from "@/lib/technician/team";
import { buttonVariants } from "@/components/ui/button-variants";
import { Fronton, FrontonSkeleton, PageBody, RowsSkeleton } from "@/components/ui/fronton";
import { Panel } from "@/components/ui/panel";
import { RowLink, RowList, RowMeta, RowTitle } from "@/components/ui/row-list";
import { Lamp, Status } from "@/components/ui/status";

import { PhotoSection } from "./photo-section";

// Profil du technicien : point d'entrée du dossier (T02), des compétences (T03), de la zone (T04) et des
// disponibilités (T05). Le fronton dit d'abord s'il reçoit des demandes, sinon ce qu'il lui manque (conditions de l'API).

export const metadata: Metadata = { title: "Mon profil" };

const DOSSIER: Record<string, string> = {
  DRAFT: "À compléter",
  SUBMITTED: "Envoyé, en attente de vérification",
  IN_REVIEW: "En cours de vérification",
  CHANGES_REQUESTED: "Compléments demandés",
  ACCEPTED: "Accepté",
  REFUSED: "Refusé",
  SUSPENDED: "Suspendu",
};

const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  timeZone: "Europe/Paris",
});

/** Critère pour recevoir des demandes : le voyant dit s'il est rempli, la ligne mène à l'endroit où le remplir. */
function Criterion({ href, title, detail, done }: { href: string; title: string; detail: string; done: boolean }) {
  return (
    <li>
      <RowLink href={href} lead={<Lamp tone={done ? "done" : "todo"} className="mx-1 size-4.5" />}>
        <RowTitle>
          <span className="sr-only">{done ? "Fait : " : "À faire : "}</span>
          {title}
        </RowTitle>
        <span className={done ? "text-sm text-muted-foreground" : "text-sm font-semibold"}>{detail}</span>
      </RowLink>
    </li>
  );
}

function Shortcut({ href, title, detail, icon }: { href: string; title: string; detail: string; icon: ReactNode }) {
  return (
    <li>
      <RowLink
        href={href}
        lead={
          <span aria-hidden="true" className="text-muted-foreground [&_svg]:size-6">
            {icon}
          </span>
        }
      >
        <RowTitle>{title}</RowTitle>
        <RowMeta>{detail}</RowMeta>
      </RowLink>
    </li>
  );
}

async function Profile() {
  const context = await getTechnicianContext();
  if (!context) return null; // le layout a déjà redirigé
  const { session, organization } = context;
  const [coverage, profileResponse] = await Promise.all([
    getCoverage(session.accessToken),
    apiFetch("/v1/me/technician-profile", { accessToken: session.accessToken }),
  ]);
  if (!coverage || !profileResponse.ok) throw new Error("Profil indisponible");
  const profile = (await profileResponse.json()) as {
    verification_status: string;
    has_photo?: boolean;
    team_member?: boolean;
    missing_requirements: { field: string; message: string }[];
  };
  const { readiness, skills, service_area: area, availability, upcoming_time_off: timeOff } = coverage;

  const skillCount = skills.categories.length + skills.equipment_types.length;
  const days = [...new Set(availability.weekly_hours.map((slot) => slot.weekday))]
    .sort()
    .map((day) => WEEKDAYS[day - 1].slice(0, 3).toLocaleLowerCase("fr"));

  const dossier = DOSSIER[profile.verification_status] ?? profile.verification_status;
  const missing = profile.missing_requirements.length;
  const criteria = [
    {
      href: "/technicien/dossier",
      title: "Mon dossier",
      action: "Compléter mon dossier",
      done: readiness.can_operate,
      // Rien à faire soi-même : le dossier d'une équipe est tenu par son responsable
      blocking: !readiness.can_operate && !profile.team_member,
      detail: profile.team_member
        ? `Celui de votre société · ${dossier}`
        : missing > 0 && profile.verification_status !== "ACCEPTED"
          ? `${dossier} · ${missing} élément${missing > 1 ? "s" : ""} à fournir`
          : dossier,
    },
    {
      href: "/technicien/competences",
      title: "Compétences",
      action: "Indiquer mes compétences",
      done: readiness.has_skills,
      blocking: !readiness.has_skills,
      detail:
        skillCount === 0
          ? "À renseigner"
          : [...skills.categories, ...skills.equipment_types]
              .map((item) => item.name)
              .slice(0, 3)
              .join(", ") + (skillCount > 3 ? ` et ${skillCount - 3} autre${skillCount > 4 ? "s" : ""}` : ""),
    },
    {
      href: "/technicien/zone",
      title: "Zone d'intervention",
      action: "Indiquer ma zone",
      done: readiness.has_service_area,
      blocking: !readiness.has_service_area,
      detail: area
        ? `${area.city}, ${area.radius_km} km autour${area.department_codes.length ? ` · départements ${area.department_codes.join(", ")}` : ""}`
        : "À renseigner",
    },
    {
      href: "/technicien/disponibilites",
      title: "Horaires et absences",
      action: "Me rendre disponible",
      done: readiness.is_available,
      blocking: !readiness.is_available,
      detail: [
        availability.is_available ? "Disponible" : "Indisponible",
        availability.is_available ? (days.length > 0 ? days.join(", ") : "à toute heure") : null,
        timeOff[0] ? `absent dès le ${dateFormat.format(new Date(timeOff[0].starts_at))}` : null,
      ]
        .filter(Boolean)
        .join(" · "),
    },
  ];
  const remaining = criteria.filter((criterion) => !criterion.done).length;
  const next = criteria.find((criterion) => criterion.blocking);
  const sells = sellsSpareParts(organization);

  return (
    <>
      <Fronton
        eyebrow={organization.trade_name ?? organization.legal_name}
        title={`${session.me.first_name} ${session.me.last_name}`}
        lead={
          <PhotoSection firstName={session.me.first_name} lastName={session.me.last_name} hasPhoto={profile.has_photo === true} />
        }
        status={
          readiness.receives_requests ? (
            <Status tone="done" className="text-base">
              Vous recevez des demandes
            </Status>
          ) : (
            <Status tone={next ? "todo" : "wait"} className="text-base">
              {remaining > 0
                ? `${remaining} critère${remaining > 1 ? "s" : ""} à remplir pour recevoir des demandes`
                : "Vous ne recevez pas encore de demandes"}
            </Status>
          )
        }
        action={
          next && !readiness.receives_requests ? (
            <Link href={next.href} className={buttonVariants({ size: "touch" })}>
              {next.action}
            </Link>
          ) : undefined
        }
      />
      <PageBody
        aside={
          <>
            <Panel id="activity-title" title="Activité">
              <RowList>
                {managesTeam(organization) ? (
                  <Shortcut href="/technicien/equipe" title="Mon équipe" detail="Vos techniciens, leurs comptes" icon={<Users />} />
                ) : null}
                <Shortcut href="/technicien/finances" title="Finances" detail="Recettes du mois, export" icon={<Wallet />} />
                <Shortcut href="/technicien/avis" title="Mes avis" detail="Notes et commentaires des clients" icon={<Star />} />
                <Shortcut
                  href={sells ? "/technicien/pieces/gerer" : "/technicien/pieces"}
                  title={sells ? "Mes pièces détachées" : "Pièces détachées"}
                  detail={sells ? "Proposer les pièces de votre stock" : "Trouver une pièce proposée près de vous"}
                  icon={<PackageSearch />}
                />
                <Shortcut
                  href="/technicien/compte"
                  title="Mon compte"
                  detail="Coordonnées, mot de passe, appareils"
                  icon={<UserRound />}
                />
              </RowList>
            </Panel>
          </>
        }
      >
        <Panel
          id="readiness-title"
          title="Vos demandes"
          description={
            readiness.receives_requests
              ? "Les demandes de votre zone, pour vos compétences, vous sont proposées pendant vos horaires."
              : "Les demandes vous sont proposées dès que ces quatre critères sont remplis."
          }
        >
          <RowList>
            {criteria.map((criterion) => (
              <Criterion key={criterion.href} href={criterion.href} title={criterion.title} detail={criterion.detail} done={criterion.done} />
            ))}
          </RowList>
        </Panel>
      </PageBody>
    </>
  );
}

export default function ProfilePage() {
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
        <Profile />
      </Suspense>
    </main>
  );
}
