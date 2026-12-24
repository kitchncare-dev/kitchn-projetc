import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ReceivedReviewBlock } from "@/components/reviews/received-review";
import { ProfileSection, SectionSkeleton } from "@/components/technician/profile-section";
import { buttonVariants } from "@/components/ui/button-variants";
import { getTechnicianContext } from "@/lib/technician/context";
import { REVIEWS_PAGE_SIZE } from "@/lib/technician/reviews";
import { fetchReceivedReviews } from "@/lib/technician/reviews-server";

// Avis reçus (F23) : moyennes des deux notes, puis chaque avis en détail (sans le nom du client), du plus récent
// au plus ancien, avec le signalement d'un commentaire injurieux.

export const metadata: Metadata = { title: "Mes avis" };

const average = (value: number | null) => (value === null ? "-" : value.toLocaleString("fr-FR", { minimumFractionDigits: 1 }));

async function Reviews({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const context = await getTechnicianContext();
  if (!context) return null;
  const raw = (await searchParams).page;
  const page = Math.max(1, Number.parseInt(Array.isArray(raw) ? (raw[0] ?? "1") : (raw ?? "1"), 10) || 1);
  const data = await fetchReceivedReviews(context.session.accessToken, page);
  if (!data) return null;
  const pages = Math.max(1, Math.ceil(data.total / REVIEWS_PAGE_SIZE));

  if (data.total === 0) {
    return (
      <div className="border-y border-border py-8">
        <h2 className="text-xl font-semibold">Aucun avis pour l&apos;instant</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          Après chaque intervention clôturée, le client a une semaine pour noter votre ponctualité et votre efficacité.
          Vous êtes prévenu à chaque nouvel avis.
        </p>
        <Link href="/technicien/affectations" className={buttonVariants({ variant: "outline", size: "touch", className: "mt-6" })}>
          Voir mes missions
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <dl className="grid grid-cols-2 gap-4 border-y border-border py-6">
        <div>
          <dt className="text-sm text-muted-foreground">Ponctualité</dt>
          <dd className="font-heading text-3xl font-bold tabular-nums">
            {average(data.punctuality_average)}
            <span className="text-base font-normal text-muted-foreground"> / 5</span>
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">Efficacité et compétence</dt>
          <dd className="font-heading text-3xl font-bold tabular-nums">
            {average(data.competence_average)}
            <span className="text-base font-normal text-muted-foreground"> / 5</span>
          </dd>
        </div>
        <p className="col-span-2 text-sm text-muted-foreground">
          Sur {data.total} avis{pages > 1 ? ` · page ${page} sur ${pages}` : ""}
        </p>
      </dl>
      <ul className="flex flex-col divide-y divide-border">
        {data.items.map((review) => (
          <li key={review.id} className="flex flex-col gap-3 py-6 first:pt-0">
            <ReceivedReviewBlock review={review} />
            <Link
              href={`/technicien/affectations/${encodeURIComponent(review.assignment_id)}`}
              className="self-start text-sm font-medium text-primary underline-offset-4 hover:underline dark:underline"
            >
              Voir la mission
            </Link>
          </li>
        ))}
      </ul>
      {pages > 1 ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Link href={`/technicien/avis?page=${page - 1}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus récents
            </Link>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Link href={`/technicien/avis?page=${page + 1}`} className={buttonVariants({ variant: "outline", size: "touch" })}>
              Plus anciens
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}

export default function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <ProfileSection title="Mes avis">
      <Suspense fallback={<SectionSkeleton />}>
        <Reviews searchParams={searchParams} />
      </Suspense>
    </ProfileSection>
  );
}
