import type { ReactNode } from "react";

import { pageWidth } from "@/components/ui/fronton";
import { cn } from "@/lib/utils";

// Mise en page commune des pages d'erreur : le fronton prend toute la page. Le code, le titre, une phrase qui dit ce qui
// s'est passé puis quoi faire, les actions, et le dessin (sous le texte sur mobile, à droite sur ordinateur).
// Composant sans état : utilisable depuis un composant serveur (404) comme client (error.tsx).
export function ErrorScene({
  code,
  title,
  illustration,
  children,
  actions,
  headingLevel = "h1",
}: {
  code: string;
  title: string;
  illustration: ReactNode;
  children: ReactNode;
  actions: ReactNode;
  headingLevel?: "h1" | "h2";
}) {
  const Heading = headingLevel;
  return (
    <div className="on-enamel flex flex-1 flex-col justify-center">
      <div className={cn(pageWidth, "grid items-center gap-10 py-10 sm:py-14 md:grid-cols-2 lg:gap-14")}>
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted-foreground">{code}</p>
          <Heading className="text-3xl font-bold text-balance sm:text-4xl">{title}</Heading>
          <div className="flex max-w-prose flex-col gap-2 text-muted-foreground">{children}</div>
          <div className="mt-5 flex flex-col gap-3 sm:flex-row">{actions}</div>
        </div>
        <div className="mx-auto w-full max-w-64 text-foreground md:max-w-sm">{illustration}</div>
      </div>
    </div>
  );
}
