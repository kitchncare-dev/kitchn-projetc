import { cva } from "class-variance-authority"

import { cn } from "@/lib/utils"

// Style des boutons fourni par le propriétaire (2026-12-24) : angles arrondis `rounded-xl`, action principale noire en
// clair et blanche en sombre, tailles 32, 40 et 48 px. Couleurs : variables `--button*` et rôles du thème (globals.css).
// Classes sans "use client" : utilisables aussi pour styler un lien dans un composant serveur.
const variants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-xl border border-transparent bg-clip-padding font-sans font-medium tracking-wide whitespace-nowrap transition-colors duration-150 outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 data-disabled:pointer-events-none data-disabled:opacity-50 data-pending:cursor-wait data-pending:opacity-90 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-button text-button-foreground hover:bg-button-hover",
        secondary:
          "border-border bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_7%)]",
        outline: "border-input/60 bg-transparent text-foreground hover:bg-muted aria-expanded:bg-muted",
        ghost: "bg-transparent text-muted-foreground hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        destructive:
          "bg-destructive text-white hover:bg-destructive/90 focus-visible:ring-destructive/40 dark:border-border dark:bg-card dark:text-destructive dark:hover:bg-muted",
        link: "text-primary underline-offset-4 hover:underline dark:underline",
      },
      size: {
        default: "h-10 gap-2.5 px-4 text-base",
        xs: "h-6 gap-1 rounded-lg px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-8 gap-2 px-3 text-sm",
        lg: "h-10 gap-2.5 px-4 text-base",
        icon: "size-10",
        "icon-xs": "size-6 rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-8",
        "icon-lg": "size-10",
        // Zone tactile de 48 px : actions principales des pages publiques et des formulaires. Un libellé long passe à la
        // ligne au lieu de déborder à 360 px.
        touch: "min-h-12 max-w-full gap-3 px-6 py-2 text-lg leading-tight whitespace-normal",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

/** Classes d'un bouton ; `className` et la variante l'emportent sur la base (classes fusionnées), lien compris. */
export const buttonVariants = (props?: Parameters<typeof variants>[0]) => cn(variants(props))
