import { cn } from "cn";
import Link from "next/link";
import type { ReactNode } from "react";

import { RowChevron, RowList, RowMeta, RowTitle, rowLinkClass } from "@/components/ui/row-list";

// Listes de l'administration : un registre. Sur ordinateur, trois colonnes alignées sous leur intitulé (qui, état,
// date) ; sur téléphone, les mêmes informations l'une sous l'autre.

const columns = "lg:grid lg:grid-cols-[minmax(0,1fr)_12rem_17rem] lg:items-center lg:gap-6";

export function RecordList({ headings, children }: { headings: [string, string, string]; children: ReactNode }) {
  return (
    <div className="flex flex-col">
      <div aria-hidden="true" className={cn("hidden px-3 pr-12 pb-2 text-sm text-muted-foreground", columns)}>
        {headings.map((heading) => (
          <span key={heading}>{heading}</span>
        ))}
      </div>
      <RowList>{children}</RowList>
    </div>
  );
}

export function RecordRow({
  href,
  lead,
  title,
  meta,
  status,
  detail,
}: {
  href: string;
  lead?: ReactNode;
  title: ReactNode;
  meta: ReactNode;
  status: ReactNode;
  detail: ReactNode;
}) {
  return (
    <li>
      <Link href={href} className={cn(rowLinkClass, "items-start lg:items-center")}>
        {lead}
        <span className={cn("flex min-w-0 flex-1 flex-col gap-1.5", columns)}>
          <span className="flex min-w-0 flex-col gap-0.5">
            <RowTitle className="break-words">{title}</RowTitle>
            <RowMeta className="break-words">{meta}</RowMeta>
          </span>
          {status}
          <span className="text-sm text-muted-foreground tabular-nums">{detail}</span>
        </span>
        <RowChevron />
      </Link>
    </li>
  );
}
