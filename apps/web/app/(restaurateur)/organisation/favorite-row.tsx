"use client";

import { ActionNotes } from "@/components/customer/action-notes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { removeFavoriteTechnician } from "@/lib/customer/favorite-actions";
import { departureText, ratingsSummary, technicianPhotoSrc, type FavoriteTechnician } from "@/lib/customer/technician-card";
import { technicianName } from "@/lib/customer/request-detail";
import { useOnlineAction } from "@/lib/customer/use-online-action";

// Ligne d'un technicien favori (R30) : photo ou initiales, note, ville de départ ; retrait en ligne.

export function FavoriteRow({ favorite, canManage }: { favorite: FavoriteTechnician; canManage: boolean }) {
  const { run, pending, offline, message, busy } = useOnlineAction();
  const name = technicianName({ first_name: favorite.first_name, last_name: favorite.last_name });
  const departure = departureText(favorite);
  return (
    <li className="flex flex-col gap-2 py-3">
      <div className="flex items-center gap-3">
        <Avatar firstName={favorite.first_name} lastName={favorite.last_name} src={technicianPhotoSrc(favorite)} size="lg" />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{name}</p>
          <p className="text-sm text-muted-foreground">
            {ratingsSummary(favorite.ratings)}
            {departure ? ` · ${departure}` : ""}
          </p>
        </div>
        {canManage ? (
          <Button
            variant="ghost"
            isDisabled={busy}
            isPending={pending}
            aria-label={`Retirer ${name} des favoris`}
            onPress={() => run(() => removeFavoriteTechnician(favorite.technician_profile_id), "Retiré de vos favoris")}
          >
            Retirer
          </Button>
        ) : null}
      </div>
      <ActionNotes offline={offline} what="changer vos favoris" message={message} />
    </li>
  );
}
