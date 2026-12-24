import { cn } from "cn";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

// Encart dans une page : une information qui change ce que la personne va faire. Aplat pâle de la couleur du sens,
// icône, texte à l'encre. `className` pour la marge seulement.

export type NoticeTone = "info" | "success" | "warning" | "danger" | "plain";

const TONES: Record<NoticeTone, { box: string; icon: string; Icon: typeof Info }> = {
  info: { box: "bg-info-soft", icon: "text-info", Icon: Info },
  success: { box: "bg-success-soft", icon: "text-success", Icon: CircleCheck },
  warning: { box: "bg-warning-soft", icon: "text-warning", Icon: TriangleAlert },
  danger: { box: "bg-destructive-soft", icon: "text-destructive", Icon: CircleAlert },
  plain: { box: "bg-muted", icon: "text-muted-foreground", Icon: Info },
};

export function Notice({
  tone = "info",
  title,
  children,
  action,
  role,
  className,
}: {
  tone?: NoticeTone;
  title?: ReactNode;
  children?: ReactNode;
  action?: ReactNode;
  role?: "status" | "alert";
  className?: string;
}) {
  const { box, icon, Icon } = TONES[tone];
  return (
    <div role={role} className={cn("flex items-start gap-3 rounded-xl px-4 py-3", box, className)}>
      <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", icon)} />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title ? <p className="font-semibold">{title}</p> : null}
        {children ? <div className={cn("text-pretty", title && "text-sm")}>{children}</div> : null}
        {action ? <div className="mt-2">{action}</div> : null}
      </div>
    </div>
  );
}
