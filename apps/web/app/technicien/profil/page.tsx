import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChevronRight, Circle, CircleCheck } from "lucide-react";

import { apiFetch } from "@/lib/api/server";
import { WEEKDAYS } from "@/lib/technician/coverage";
import { getCoverage, getTechnicianContext } from "@/lib/technician/context";
import { sellsSpareParts } from "@/lib/spare-parts/types";
import { managesTeam } from "@/lib/technician/team";
import { cn } from "@/lib/utils";
import { PhotoSection } from "@/components/account/photo-section";
import { Panel } from "@/components/ui/panel";

// Profil du technicien : point d'entrée du dossier (T02), des compétences (T03), de la zone (T04) et des
// disponibilités (T05). Dit d'abord ce qu'il manque pour recevoir des demandes (conditions de l'API).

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

function Row({ href, title, detail, todo }: { href: string; title: string; detail: string; todo: boolean }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-16 items-center justify-between gap-3 rounded-md px-2 py-4 hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className="min-w-0">
          <span className="block font-medium">{title}</span>
          <span className={cn("block text-sm", todo ? "font-medium text-primary" : "text-muted-foreground")}>
            {detail}
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
      </Link>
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
    team_member?: boolean;
    missing_requirements: { field: string; message: string }[];
  };
  const { readiness, skills, service_area: area, availability, upcoming_time_off: timeOff } = coverage;

  const conditions = [
    { done: readiness.can_operate, label: "Dossier accepté et justificatifs valables" },
    { done: readiness.has_skills, label: "Compétences renseignées" },
    { done: readiness.has_service_area, label: "Zone d'intervention renseignée" },
    { done: readiness.is_available, label: "Disponible pour recevoir des demandes" },
  ];
  const skillCount = skills.categories.length + skills.equipment_types.length;
  const days = [...new Set(availability.weekly_hours.map((slot) => slot.weekday))]
    .sort()
    .map((day) => WEEKDAYS[day - 1].slice(0, 3).toLocaleLowerCase("fr"));

  return (
    <div className="flex flex-col gap-4 sm:gap-6">
      <Panel id="readiness-title" title={readiness.receives_requests ? "Vous recevez des demandes" : "Pour recevoir des demandes"}>
        {readiness.receives_requests ? (
          <p className="text-muted-foreground">
            Les demandes de votre zone, pour vos compétences, vous sont proposées pendant vos horaires.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {conditions.map((condition) => (
              <li key={condition.label} className="flex items-start gap-2">
                {condition.done ? (
                  <CircleCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-primary" />
                ) : (
                  <Circle aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                )}
                <span className={condition.done ? "text-muted-foreground" : undefined}>
                  <span className="sr-only">{condition.done ? "Fait : " : "À faire : "}</span>
                  {condition.label}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <Panel id="photo-title" title="Photo de profil">
        <PhotoSection firstName={session.me.first_name} lastName={session.me.last_name} hasPhoto={session.me.has_photo === true} owner="technician" />
      </Panel>

      <Panel id="activity-title" title="Mon activité">
        <ul className="divide-y divide-border border-y border-border">
          <Row
            href="/technicien/dossier"
            title="Mon dossier"
            detail={
              profile.team_member
                ? `Celui de votre société · ${DOSSIER[profile.verification_status] ?? profile.verification_status}`
                : profile.missing_requirements.length > 0 && profile.verification_status !== "ACCEPTED"
                ? `${DOSSIER[profile.verification_status] ?? profile.verification_status} · ${profile.missing_requirements.length} élément${profile.missing_requirements.length > 1 ? "s" : ""} à fournir`
                : (DOSSIER[profile.verification_status] ?? profile.verification_status)
            }
            todo={!readiness.can_operate && !profile.team_member}
          />
          {managesTeam(organization) ? (
            <Row
              href="/technicien/equipe"
              title="Mon équipe"
              detail="Vos techniciens, leurs comptes"
              todo={false}
            />
          ) : null}
          <Row
            href="/technicien/competences"
            title="Compétences"
            detail={
              skillCount === 0
                ? "À renseigner"
                : [...skills.categories, ...skills.equipment_types]
                    .map((item) => item.name)
                    .slice(0, 3)
                    .join(", ") + (skillCount > 3 ? ` et ${skillCount - 3} autre${skillCount > 4 ? "s" : ""}` : "")
            }
            todo={!readiness.has_skills}
          />
          <Row
            href="/technicien/zone"
            title="Zone d'intervention"
            detail={
              area
                ? `${area.city}, ${area.radius_km} km autour${area.department_codes.length ? ` · départements ${area.department_codes.join(", ")}` : ""}`
                : "À renseigner"
            }
            todo={!readiness.has_service_area}
          />
          <Row
            href="/technicien/disponibilites"
            title="Horaires et absences"
            detail={[
              availability.is_available ? "Disponible" : "Indisponible",
              availability.is_available
                ? days.length > 0
                  ? days.join(", ")
                  : "à toute heure"
                : null,
              timeOff[0] ? `absent dès le ${dateFormat.format(new Date(timeOff[0].starts_at))}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
            todo={!readiness.is_available}
          />
          <Row href="/technicien/finances" title="Finances" detail="Recettes du mois, export" todo={false} />
          <Row href="/technicien/avis" title="Mes avis" detail="Notes et commentaires des clients" todo={false} />
          <Row
            href={sellsSpareParts(organization) ? "/technicien/pieces/gerer" : "/technicien/pieces"}
            title={sellsSpareParts(organization) ? "Mes pièces détachées" : "Pièces détachées"}
            detail={
              sellsSpareParts(organization)
                ? "Proposer les pièces de votre stock"
                : "Trouver une pièce proposée près de vous"
            }
            todo={false}
          />
          <Row
            href="/technicien/compte"
            title="Mon compte"
            detail="Coordonnées, mot de passe, appareils connectés"
            todo={false}
          />
        </ul>
      </Panel>
    </div>
  );
}

function ProfileSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-6">
      <div className="h-8 w-2/3 animate-pulse rounded-md bg-muted" />
      <div className="h-24 animate-pulse rounded-md bg-muted" />
      <div className="h-64 animate-pulse rounded-md bg-muted" />
    </div>
  );
}

export default function ProfilePage() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Mon profil</h1>
        <div className="mt-8">
          <Suspense fallback={<ProfileSkeleton />}>
            <Profile />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
