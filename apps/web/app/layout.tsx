import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { COLOR_SCHEME_SCRIPT } from "@/lib/theme/color-scheme";
import { DEFAULT_PALETTE, PALETTES } from "@/lib/theme/palettes";
import { fetchSitePalette } from "@/lib/theme/site-palette";
import { cn } from "@/lib/utils";

// Polices auto-hébergées (sous-ensemble latin, qui couvre le français) : fichiers variables,
// un seul fichier par famille sert toutes les graisses.
// Titres : Archivo, chasse figée à 86 % (graisses 500 à 800). Texte : IBM Plex Sans.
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

export const metadata: Metadata = {
  title: {
    default: "Kitchn : maintenance des équipements de cuisine professionnelle",
    template: "%s · Kitchn",
  },
  description:
    "Cafés, hôtels et restaurants : signalez une panne d’équipement, un technicien qualifié à proximité accepte la demande. Frais de déplacement affichés avant l’envoi.",
};

/** Barre du navigateur mobile dans la couleur du fronton : la page commence en haut de l'écran. */
export async function generateViewport(): Promise<Viewport> {
  const palette = await fetchSitePalette();
  return { themeColor: PALETTES.find((item) => item.id === palette)?.swatches[0] };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Palette de tout le site, choisie dans la console (Apparence) : la même pour tous les visiteurs.
  const palette = await fetchSitePalette();
  return (
    <html
      lang="fr"
      suppressHydrationWarning
      data-palette={palette === DEFAULT_PALETTE ? undefined : palette}
      className={cn("h-full antialiased", display.variable, text.variable)}
    >
      <head>
        {/* Thème clair ou sombre choisi sur l'appareil, appliqué avant le premier affichage */}
        <script dangerouslySetInnerHTML={{ __html: COLOR_SCHEME_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
