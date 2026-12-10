"use client";

import { Button } from "@/components/ui/button";
import { resolveReviewReport } from "@/lib/admin/review-report-actions";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Décision sur un avis signalé : conserver l'avis, ou masquer son commentaire (les notes restent).

export function ReportDecision({ reportId }: { reportId: string }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button
          variant="outline"
          size="touch"
          isDisabled={busy}
          isPending={pending}
          onPress={() => run(() => resolveReviewReport(reportId, "COMMENT_HIDDEN"), "Commentaire masqué")}
        >
          Masquer le commentaire
        </Button>
        <Button
          variant="ghost"
          size="touch"
          isDisabled={busy}
          onPress={() => run(() => resolveReviewReport(reportId, "KEPT"), "Avis conservé")}
        >
          Conserver l&apos;avis
        </Button>
      </div>
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour décider.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
    </div>
  );
}
