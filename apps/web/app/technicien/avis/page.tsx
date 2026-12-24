import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { ReceivedReviewBlock } from "@/components/reviews/received-review";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { BackLink, Fronton, PageBody, PageSkeleton } from "@/components/ui/fronton";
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

  const back = <BackLink href="/technicien/profil">Mon profil</BackLink>;

  if (data.total === 0) {
    return (
      <>
        <Fronton back={back} title="Mes avis" />
        <PageBody>
          <EmptyState
            title="Aucun avis pour l'instant"
            action={
              <Link href="/technicien/affectations" className={buttonVariants({ variant: "outline", size: "touch" })}>
                Voir mes missions
              </Link>
            }
          >
            Après chaque intervention clôturée, le client a une semaine pour noter votre ponctualité et votre efficacité.
            Vous êtes prévenu à chaque nouvel avis.
          </EmptyState>
        </PageBody>
      </>
    );
  }

  return (
    <>
      <Fronton
        back={back}
        title="Mes avis"
        meta={
          <p>
            Sur {data.total} avis{pages > 1 ? ` · page ${page} sur ${pages}` : ""}
          </p>
        }
      >
        <dl className="flex gap-x-10 gap-y-4">
          <Average label="Ponctualité" value={data.punctuality_average} />
          <Average label="Efficacité et compétence" value={data.competence_average} />
        </dl>
      </Fronton>
      <PageBody>
        <ul className="divide-y divide-border border-b border-border">
          {data.items.map((review) => (
            <li key={review.id} className="flex flex-col gap-3 py-6 first:pt-0">
              <ReceivedReviewBlock review={review} />
              <Link
                href={`/technicien/affectations/${encodeURIComponent(review.assignment_id)}`}
                className="inline-flex min-h-11 items-center self-start text-sm text-anchor"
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
      </PageBody>
    </>
  );
}

function Average({ label, value }: { label: string; value: number | null }) {
  return (
    <div>
      <dd className="font-heading text-3xl font-bold">
        {average(value)}
        <span className="text-base font-normal text-muted-foreground"> / 5</span>
      </dd>
      <dt className="text-sm text-muted-foreground">{label}</dt>
    </div>
  );
}

export default function ReviewsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <main id="contenu" className="flex flex-1 flex-col">
      <Suspense fallback={<PageSkeleton title="Mes avis" back={<BackLink href="/technicien/profil">Mon profil</BackLink>} />}>
        <Reviews searchParams={searchParams} />
      </Suspense>
    </main>
  );
}
