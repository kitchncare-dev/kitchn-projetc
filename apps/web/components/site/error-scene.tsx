import type { ReactNode } from "react";

// Mise en page commune des pages d'erreur : une pastille avec le code, le titre, une phrase qui dit ce qui s'est
// passé puis quoi faire, les actions, et le dessin (au-dessus sur mobile, à droite sur ordinateur).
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
    <div className="mx-auto grid w-full max-w-4xl items-center gap-8 md:grid-cols-2">
      <div className="mx-auto w-full max-w-xs text-foreground md:order-2 md:max-w-sm">{illustration}</div>
      <div className="flex flex-col gap-2">
        <p className="w-fit rounded-full bg-muted px-3 py-1 text-sm font-medium tabular-nums text-muted-foreground">
          {code}
        </p>
        <Heading className="mt-2 text-3xl font-bold tracking-tight text-balance">{title}</Heading>
        <div className="flex max-w-prose flex-col gap-2 text-muted-foreground">{children}</div>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">{actions}</div>
      </div>
    </div>
  );
}
