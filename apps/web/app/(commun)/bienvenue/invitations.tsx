"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

import { ResendVerification } from "@/components/site/resend-verification";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toaster";
import { useIsOffline } from "@/lib/offline/connection";
import { roleLabel } from "@/lib/session/labels";

import { declineInvitation, joinInvitation } from "./actions";

export type Invitation = {
  id: string;
  organization_id: string;
  organization_name: string;
  role: string;
  expires_at: string;
};

const day = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeZone: "Europe/Paris" });

/** Invitations en attente : « Rejoindre » ouvre l'espace de l'organisation, « Refuser » la retire de la liste. */
export function Invitations({
  invitations,
  emailVerified,
}: {
  invitations: Invitation[];
  /** Répondre exige une adresse vérifiée (contrôlé par l'API) : l'invitation est nominative. */
  emailVerified: boolean;
}) {
  const offline = useIsOffline();
  // Refus affiché tout de suite ; la ligne revient si l'API refuse.
  const [declined, setDeclined] = useState<string[]>([]);
  const visible = invitations.filter((item) => !declined.includes(item.id));
  if (visible.length === 0) return null;

  return (
    <section aria-labelledby="invitations-titre" className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <h2 id="invitations-titre" className="text-xl font-semibold">
          {visible.length > 1 ? "Vos invitations" : "Votre invitation"}
        </h2>
        <p className="text-muted-foreground">
          {visible.length > 1
            ? "Des organisations vous invitent à les rejoindre sur Kitchn."
            : "Une organisation vous invite à la rejoindre sur Kitchn."}
        </p>
      </div>
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour répondre à une invitation.
        </p>
      ) : null}
      {emailVerified ? null : (
        <div className="flex flex-col items-start gap-3">
          <p>
            Pour répondre, confirmez d&apos;abord votre adresse e-mail avec le lien que nous vous avons envoyé, puis
            rechargez cette page.
          </p>
          <ResendVerification />
        </div>
      )}
      <ul className="divide-y divide-border border-y border-border">
        {visible.map((invitation) => (
          <InvitationRow
            key={invitation.id}
            invitation={invitation}
            disabled={offline || !emailVerified}
            onDeclined={() => setDeclined((current) => [...current, invitation.id])}
            onRestored={() => setDeclined((current) => current.filter((id) => id !== invitation.id))}
          />
        ))}
      </ul>
    </section>
  );
}

function InvitationRow({
  invitation,
  disabled,
  onDeclined,
  onRestored,
}: {
  invitation: Invitation;
  disabled: boolean;
  onDeclined: () => void;
  onRestored: () => void;
}) {
  const router = useRouter();
  const [joining, startJoin] = useTransition();
  const [message, setMessage] = useState<string | null>(null);
  const messageId = `invitation-${invitation.id}-message`;

  function join() {
    setMessage(null);
    startJoin(async () => {
      // En cas de succès, l'action redirige vers l'espace de l'organisation.
      const result = await joinInvitation(invitation.id);
      if (!result.ok) setMessage(result.message);
    });
  }

  async function decline() {
    setMessage(null);
    onDeclined();
    const result = await declineInvitation(invitation.id);
    if (result.ok) {
      toast({ title: "Invitation refusée", description: invitation.organization_name });
      router.refresh();
      return;
    }
    onRestored();
    setMessage(result.message);
  }

  return (
    <li className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-medium">{invitation.organization_name}</p>
        <p className="text-sm text-muted-foreground">
          {roleLabel(invitation.role)} · valable jusqu&apos;au {day.format(new Date(invitation.expires_at))}
        </p>
        {message ? (
          <p id={messageId} role="alert" className="mt-2 text-sm font-medium text-destructive">
            {message}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col-reverse gap-2 sm:flex-row">
        <Button
          variant="outline"
          size="touch"
          isDisabled={joining || disabled}
          onPress={() => void decline()}
          aria-describedby={message ? messageId : undefined}
        >
          Refuser
        </Button>
        <Button
          size="touch"
          isDisabled={joining || disabled}
          onPress={join}
          aria-describedby={message ? messageId : undefined}
        >
          {joining ? (
            <>
              <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
              Adhésion…
            </>
          ) : (
            "Rejoindre"
          )}
        </Button>
      </div>
    </li>
  );
}
