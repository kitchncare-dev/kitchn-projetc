"use client";

import "./globals.css";

import localFont from "next/font/local";
import Link from "next/link";

import { SmokingOven } from "@/components/site/error-illustrations";
import { ErrorScene } from "@/components/site/error-scene";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { COLOR_SCHEME_SCRIPT } from "@/lib/theme/color-scheme";
import { cn } from "@/lib/utils";

// Erreur dans la mise en page racine elle-même : cette page remplace tout le document (Next.js), elle charge donc
// ses propres styles, polices et thème clair ou sombre. Teinte de référence : celle choisie dans la console est
// lue par la mise en page racine, justement en panne ici.
const display = localFont({
  src: "./fonts/archivo-condensed-latin.woff2",
  weight: "500 800",
  variable: "--font-display",
  display: "swap",
});

const text = localFont({
  src: "./fonts/ibm-plex-sans-latin.woff2",
  weight: "100 700",
  variable: "--font-text",
  display: "swap",
});

export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="fr" data-palette="encre" suppressHydrationWarning className={cn("h-full antialiased", display.variable, text.variable)}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_SCRIPT }} />
        <meta name="robots" content="noindex" />
      </head>
      <body className="flex min-h-full flex-col">
        <title>Service indisponible · Kitchn</title>
        <main id="contenu" className="flex flex-1 flex-col">
          <ErrorScene
            code="Erreur 500"
            title="Le four a surchauffé"
            illustration={<SmokingOven className="w-full" />}
            actions={
              <>
                <Button type="button" size="touch" onPress={() => retry()}>
                  Réessayer
                </Button>
                <Link href="/" prefetch={false} className={buttonVariants({ variant: "outline", size: "touch" })}>
                  Retour à l&apos;accueil
                </Link>
              </>
            }
          >
            <p>Le problème vient de chez nous, pas de votre côté. Réessayez dans quelques instants.</p>
          </ErrorScene>
        </main>
      </body>
    </html>
  );
}
