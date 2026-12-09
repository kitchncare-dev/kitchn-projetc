import type { Metadata } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { PALETTE_SCRIPT } from "@/lib/theme/palettes";
import { cn } from "@/lib/utils";

// Polices auto-hébergées (sous-ensemble latin, qui couvre le français) : fichiers variables,
// un seul fichier par famille sert toutes les graisses.
const display = localFont({
  src: "./fonts/space-grotesk-latin.woff2",
  weight: "300 700",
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
    "Cafés, hôtels et restaurants : signalez une panne d'équipement, un technicien qualifié à proximité accepte la demande. Frais de déplacement affichés avant l'envoi.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // `data-palette` est posé avant l'affichage par le script ci-dessous (palette choisie dans la console).
    <html lang="fr" suppressHydrationWarning className={cn("h-full antialiased", display.variable, text.variable)}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: PALETTE_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
