// Messages sous un groupe de boutons confirmés en ligne : hors ligne, puis refus de l'API.

export function ActionNotes({ offline, what, message }: { offline: boolean; what: string; message: string | null }) {
  return (
    <>
      {offline ? (
        <p role="status" className="text-sm text-muted-foreground">
          Connexion nécessaire pour {what}.
        </p>
      ) : null}
      {message ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {message}
        </p>
      ) : null}
    </>
  );
}
