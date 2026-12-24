import { cva } from "class-variance-authority"

// Boutons du site (docs/web/identite-visuelle.md, section 7), sans "use client" : utilisables aussi pour styler un
// lien dans un composant serveur. `default` est la touche jaune (utilitaire `key` de globals.css), une par écran.
// Focus : contour global de globals.css. Zones tactiles : 44 px par défaut, 52 px pour l'action principale (`touch`).
export const buttonVariants = cva(
  "group/button inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md border-[1.5px] text-base font-semibold whitespace-nowrap no-underline transition-[color,background-color,border-color,box-shadow,transform] duration-100 ease-out select-none disabled:pointer-events-none disabled:text-muted-foreground data-disabled:pointer-events-none data-disabled:text-muted-foreground data-pending:cursor-wait aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-5",
  {
    variants: {
      variant: {
        /** Primaire : fait avancer. */
        default: "key",
        /** Secondaire : une autre issue possible. */
        outline:
          "border-foreground bg-transparent text-foreground hover:bg-accent aria-expanded:bg-accent disabled:border-border data-disabled:border-border data-pressed:bg-secondary",
        /** Tertiaire : un outil de la page (itinéraire, appeler, filtrer). */
        secondary:
          "border-transparent bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklab,var(--secondary),var(--foreground)_9%)] aria-expanded:bg-accent disabled:bg-muted data-disabled:bg-muted",
        /** Action d'appoint, dans une ligne ou une barre. */
        ghost: "border-transparent text-foreground hover:bg-secondary aria-expanded:bg-secondary",
        /** Supprimer, refuser, se désister. */
        destructive: "border-transparent text-destructive hover:bg-destructive-soft data-pressed:bg-destructive-soft",
        /** Confirmation finale d'une action irréversible. */
        danger: "border-transparent bg-destructive text-background hover:opacity-90",
        link: "border-transparent text-anchor",
      },
      size: {
        default: "h-11 gap-2 px-4",
        xs: "h-7 gap-1 px-2 text-sm [&_svg:not([class*='size-'])]:size-3.5",
        sm: "h-9 gap-1.5 px-3 text-sm [&_svg:not([class*='size-'])]:size-4",
        lg: "h-12 gap-2 px-5",
        icon: "size-11",
        "icon-xs": "size-7 [&_svg:not([class*='size-'])]:size-3.5",
        "icon-sm": "size-9 [&_svg:not([class*='size-'])]:size-4",
        "icon-lg": "size-11",
        touch: "h-13 gap-2 px-5",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)
