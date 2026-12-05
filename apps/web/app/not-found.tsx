import Link from "next/link";

import { buttonVariants } from "@/components/ui/button-variants";

export const metadata = { title: "Page introuvable" };

export default function NotFound() {
  return (
    <main id="contenu" className="flex-1 px-4 pt-10 pb-16 sm:px-6 sm:pt-16">
      <div className="mx-auto w-full max-w-2xl">
        <h1 className="text-3xl font-semibold tracking-tight">Page introuvable</h1>
        <p className="mt-2 text-muted-foreground">
          Cette adresse ne correspond à aucune page, ou elle ne fait pas partie de votre espace.
        </p>
        <Link href="/" prefetch={false} className={buttonVariants({ size: "touch", className: "mt-8" })}>
          Retour à l&apos;accueil
        </Link>
      </div>
    </main>
  );
}
