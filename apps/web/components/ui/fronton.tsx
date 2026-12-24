import { cn } from "cn";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";

// Le fronton (docs/web/identite-visuelle.md, section 2) : bandeau émaillé en tête de chaque page connectée, dans le
// prolongement de la barre du haut. Il dit où je suis (`title`), quel est l'état (`status`, `meta`) et quoi faire
// (`action`, la seule touche jaune de l'écran). Dessous, le corps de la page (`PageBody`), au même bord gauche.

/** Conteneur commun : même bord gauche sur toutes les pages. */
export const pageWidth = "mx-auto w-full max-w-page px-4 sm:px-6 lg:px-8";

export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="-ml-1 inline-flex min-h-11 items-center gap-2 rounded-md px-1 text-sm font-medium text-muted-foreground hover:text-foreground"
    >
      <ArrowLeft aria-hidden="true" className="size-4" />
      {children}
    </Link>
  );
}

export function Fronton({
  back,
  eyebrow,
  title,
  titleClassName,
  status,
  meta,
  lead,
  action,
  children,
  tabs,
  className,
}: {
  /** Lien de retour (`BackLink`). */
  back?: ReactNode;
  /** Contexte au-dessus du titre, en casse normale (date, type d'appareil). */
  eyebrow?: ReactNode;
  title: ReactNode;
  titleClassName?: string;
  status?: ReactNode;
  /** Informations clés sous le titre. */
  meta?: ReactNode;
  /** Élément visuel à droite du titre (avatar, pictogramme). */
  lead?: ReactNode;
  /** L'action de la page, la touche en premier. Pleine largeur sur téléphone, à droite sur ordinateur. */
  action?: ReactNode;
  children?: ReactNode;
  /** Onglets posés au bas du fronton (`TabLinks`). */
  tabs?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("on-enamel", className)}>
      <div className={cn(pageWidth, "flex flex-col gap-4 pb-5 sm:pb-7", back ? "pt-1 sm:pt-3" : "pt-5 sm:pt-9", tabs && "pb-4 sm:pb-5")}>
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between md:gap-8">
          <div className="flex min-w-0 flex-1 flex-col">
            {back}
            <div className="flex items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-1.5">
                {eyebrow ? <div className="text-sm text-muted-foreground">{eyebrow}</div> : null}
                <h1 className={cn("text-3xl font-bold break-words", titleClassName)}>{title}</h1>
                {meta ? <div className="text-sm text-muted-foreground sm:text-base">{meta}</div> : null}
                {status ? <div className="mt-1">{status}</div> : null}
              </div>
              {lead}
            </div>
          </div>
          {action ? <div className="flex flex-col gap-3 md:shrink-0 md:flex-row-reverse md:items-end [&>*]:w-full md:[&>*]:w-auto">{action}</div> : null}
        </div>
        {children}
      </div>
      {tabs ? <div className={pageWidth}>{tabs}</div> : null}
    </header>
  );
}

/** Corps de la page, sous le fronton. `aside` : panneau d'appui à droite, sur ordinateur. */
export function PageBody({
  children,
  aside,
  className,
}: {
  children: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  if (aside) {
    return (
      <div className={cn(pageWidth, "grid flex-1 content-start gap-10 py-6 sm:py-9 lg:grid-cols-[minmax(0,1fr)_21rem] lg:gap-14", className)}>
        <div className="flex min-w-0 flex-col gap-10">{children}</div>
        <div className="flex min-w-0 flex-col gap-10">{aside}</div>
      </div>
    );
  }
  return <div className={cn(pageWidth, "flex flex-1 flex-col gap-10 py-6 sm:py-9", className)}>{children}</div>;
}

/** Attente d'un fronton dont le titre dépend des données. */
export function FrontonSkeleton({ action = false }: { action?: boolean }) {
  return (
    <div aria-hidden="true" className="on-enamel">
      <div className={cn(pageWidth, "flex flex-col gap-3 pt-6 pb-6 sm:pt-10 sm:pb-8")}>
        <div className="h-4 w-28 animate-pulse rounded-md bg-muted" />
        <div className="h-8 w-2/3 max-w-sm animate-pulse rounded-md bg-muted" />
        <div className="h-4 w-1/2 max-w-xs animate-pulse rounded-md bg-muted" />
        {action ? <div className="mt-2 h-13 animate-pulse rounded-md bg-muted sm:w-60" /> : null}
      </div>
    </div>
  );
}

/** Attente d'une page dont le titre est connu : le fronton est déjà le bon, rien ne saute à l'arrivée des données. */
export function PageSkeleton({
  title,
  back,
  action = false,
  tabs = false,
  children,
}: {
  title: ReactNode;
  back?: ReactNode;
  action?: boolean;
  tabs?: boolean;
  children?: ReactNode;
}) {
  return (
    <>
      <Fronton
        title={title}
        back={back}
        action={action ? <div aria-hidden="true" className="h-13 animate-pulse rounded-md bg-muted md:min-w-56" /> : undefined}
        tabs={tabs ? <div aria-hidden="true" className="h-11" /> : undefined}
      />
      <PageBody>{children ?? <RowsSkeleton />}</PageBody>
    </>
  );
}

/** Attente d'un formulaire. */
export function FormSkeleton({ fields = 4 }: { fields?: number }) {
  return (
    <div aria-hidden="true" className="flex max-w-2xl flex-col gap-6">
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <div className="h-4 w-32 animate-pulse rounded-md bg-muted" />
          <div className="h-13 animate-pulse rounded-md bg-muted" />
        </div>
      ))}
    </div>
  );
}

/** Attente d'une liste en lignes. */
export function RowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div aria-hidden="true" className="divide-y divide-border border-y border-border">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="flex items-center gap-4 py-4">
          <div className="size-9 shrink-0 animate-pulse rounded-md bg-muted" />
          <div className="flex flex-1 flex-col gap-2">
            <div className="h-4 w-1/2 animate-pulse rounded-md bg-muted" />
            <div className="h-3.5 w-3/4 animate-pulse rounded-md bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
