import { cn } from "cn";

// Sélecteur à deux ou trois positions, dans le corps d'une page (thème, HT / TTC, Trouver / Gérer) : un seul bloc cerné
// à l'encre, la position choisie est pleine.

export const segmentedClass = "flex w-full overflow-hidden rounded-md border-[1.5px] border-foreground bg-background";

export const segmentClass = (current: boolean) =>
  cn(
    "flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-1.5 px-3 text-center text-sm font-semibold whitespace-nowrap transition-colors duration-100 not-first:border-l-[1.5px] not-first:border-foreground focus-visible:-outline-offset-3",
    current ? "bg-foreground text-background focus-visible:outline-background" : "text-foreground hover:bg-accent",
  );
