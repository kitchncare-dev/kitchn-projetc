import { cn } from "cn";
import type { ReactNode } from "react";

// Plaque signalétique : les caractéristiques d'un appareil, d'une entreprise, d'une adresse. Grille cernée à l'encre,
// libellé au-dessus de la valeur, comme la plaque rivetée sur une machine. Une valeur longue prend toute la largeur
// (`wide`) ; une valeur absente (`null`, vide) n'est pas affichée.

export type PlateItem = { label: string; value: ReactNode; wide?: boolean };

/** Place les cases : une case seule en fin de ligne prend toute la largeur. */
function layout(items: PlateItem[], columns: 1 | 2): (PlateItem & { wide: boolean })[] {
  let column = 0;
  return items.map((item, index) => {
    const alone = column === 0 && (index === items.length - 1 || Boolean(items[index + 1]?.wide));
    const wide = Boolean(item.wide) || columns === 1 || alone;
    column = wide ? 0 : 1 - column;
    return { ...item, wide };
  });
}

export function Plate({
  items,
  className,
  columns = 2,
}: {
  items: (PlateItem | null | false | undefined)[];
  className?: string;
  columns?: 1 | 2;
}) {
  const cells = layout(items.filter((item): item is PlateItem => Boolean(item) && Boolean((item as PlateItem).value)), columns);
  if (cells.length === 0) return null;
  return (
    <dl
      className={cn(
        "grid gap-px overflow-hidden rounded-xl border-[1.5px] border-foreground bg-border",
        columns === 2 ? "grid-cols-2" : "grid-cols-1",
        className,
      )}
    >
      {cells.map(({ label, value, wide }) => (
        <div key={label} className={cn("flex min-w-0 flex-col gap-0.5 bg-background px-3 py-2.5 sm:px-4", wide && columns === 2 && "col-span-2")}>
          <dt className="text-sm text-muted-foreground">{label}</dt>
          <dd className="font-semibold break-words">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
