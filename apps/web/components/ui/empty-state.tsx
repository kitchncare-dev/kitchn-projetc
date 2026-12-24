import { cn } from "cn";
import type { ReactNode } from "react";

// Liste vide : ce qui viendra ici et le premier geste pour y arriver. Fond inox, sans illustration.

export function EmptyState({ title, children, action, className }: { title: ReactNode; children?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-start gap-4 rounded-xl bg-muted p-5 sm:p-7", className)}>
      <div className="flex max-w-prose flex-col gap-1.5">
        <p className="font-heading text-xl font-bold">{title}</p>
        {children ? <div className="text-muted-foreground">{children}</div> : null}
      </div>
      {action}
    </div>
  );
}
