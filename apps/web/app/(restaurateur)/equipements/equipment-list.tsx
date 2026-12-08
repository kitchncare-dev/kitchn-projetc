"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, CloudUpload, Flame, Snowflake } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { CardList, CardMeta, CardTitle, cardClass, cardLinkClass } from "@/components/ui/card-list";
import { SearchField } from "@/components/ui/search-field";
import { StatusPill } from "@/components/ui/status-pill";
import { toast } from "@/components/ui/toaster";
import {
  EQUIPMENT_PAGE_SIZE,
  THERMAL_LABEL,
  equipmentBffPath,
  equipmentDetail,
  equipmentHref,
  equipmentKey,
  type EquipmentFilters,
  type EquipmentPage,
  type EquipmentSummary,
} from "@/lib/customer/equipment";
import {
  EQUIPMENT_ARCHIVE_KIND,
  EQUIPMENT_CREATE_KIND,
  EQUIPMENT_RESTORE_KIND,
  isArchivedNow,
  type ArchiveVariables,
} from "@/lib/customer/equipment-outbox";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { cancelQueued, enqueue } from "@/lib/offline/outbox";
import { cn } from "@/lib/utils";

// Liste R10 branchée sur le cache client (ADR 0013) : premier affichage rendu par le serveur, puis cache
// persistant, relu en arrière-plan. Recherche à la saisie (hors ligne : dans la liste gardée sur l'appareil).
// Archiver et restaurer sont appliqués tout de suite, mis en file, et s'annulent depuis la notification.

const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

const normalize = (value: string) =>
  value.toLocaleLowerCase("fr").normalize("NFD").replace(/\p{Diacritic}/gu, "");

/** Recherche dans une liste déjà lue (hors ligne) : nom, marque, modèle, numéro de série. */
function matches(item: EquipmentSummary, q: string) {
  const text = normalize(
    [item.display_name, item.brand?.name, item.custom_brand_name, item.model, item.serial_number]
      .filter(Boolean)
      .join(" "),
  );
  return normalize(q)
    .split(/\s+/)
    .every((word) => text.includes(word));
}

export function EquipmentList({
  organizationId,
  ownerId,
  libraryId,
  archived,
  initial,
  canManage,
  showPlace,
}: {
  organizationId: string;
  ownerId: string;
  libraryId: string | undefined;
  archived: boolean;
  initial: EquipmentPage;
  canManage: boolean;
  /** Plusieurs établissements : chaque ligne dit où se trouve l'équipement. */
  showPlace: boolean;
}) {
  const offline = useIsOffline();
  const client = useQueryClient();
  const [search, setSearch] = useState("");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const countRef = useRef<HTMLParagraphElement>(null);

  // La recherche part 300 ms après la dernière frappe.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQ(search.trim().slice(0, 100));
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  const filters: EquipmentFilters = { libraryId, archived, q, page };
  const base: EquipmentFilters = { libraryId, archived, q: "", page: 1 };
  const isBase = q === "" && page === 1;
  const query = useQuery({
    queryKey: equipmentKey(organizationId, filters),
    queryFn: ({ signal }) => bffGet<EquipmentPage>(equipmentBffPath(filters), signal),
    initialData: isBase ? initial : undefined,
    initialDataUpdatedAt: isBase ? initial.fetchedAt : undefined,
    placeholderData: keepPreviousData,
  });

  // Hors ligne, une recherche jamais faite se fait dans la première page gardée sur l'appareil.
  const cachedBase = client.getQueryData<EquipmentPage>(equipmentKey(organizationId, base)) ?? initial;
  const localSearch = offline && q !== "" && (query.isPlaceholderData || !query.data);
  const found = localSearch ? cachedBase.items.filter((item) => matches(item, q)) : [];
  const data: EquipmentPage = localSearch
    ? { ...cachedBase, items: found, total: found.length }
    : (query.data ?? cachedBase);

  const outbox = useOutbox();
  const queuedCreates = outbox.filter((item) => item.kind === EQUIPMENT_CREATE_KIND && item.status !== "failed");
  const rows = data.items.map((item) => ({ item, archivedNow: isArchivedNow(item, outbox, data.fetchedAt) }));
  const visible = archived ? rows : rows.filter((row) => !row.archivedNow);
  const total = Math.max(0, data.total - (rows.length - visible.length));
  const pages = Math.max(1, Math.ceil(data.total / EQUIPMENT_PAGE_SIZE));
  const stale = offline || query.isError;

  async function toggleArchive(item: EquipmentSummary, archive: boolean) {
    const kind = archive ? EQUIPMENT_ARCHIVE_KIND : EQUIPMENT_RESTORE_KIND;
    const queued = await enqueue<ArchiveVariables>({
      kind,
      ownerId,
      variables: { equipmentId: item.id },
      fileIds: [],
      label: `${archive ? "Archivage" : "Restauration"} : ${item.display_name}`,
    });
    // La ligne disparaît : le focus revient sur le décompte, juste au-dessus de la liste.
    if (archive && !archived) countRef.current?.focus();
    toast({
      title: archive ? `« ${item.display_name} » archivé` : `« ${item.display_name} » restauré`,
      description: archive
        ? "Il n'apparaît plus dans vos équipements ni dans une nouvelle demande."
        : undefined,
      action: {
        label: "Annuler",
        onAction: () => void undo(queued.id, item, archive),
      },
    });
  }

  /** « Annuler » : retiré de la file s'il n'est pas parti, sinon l'action inverse est mise en file. */
  async function undo(queuedId: string, item: EquipmentSummary, archive: boolean) {
    const removed = await cancelQueued(queuedId);
    if (!removed)
      await enqueue<ArchiveVariables>({
        kind: archive ? EQUIPMENT_RESTORE_KIND : EQUIPMENT_ARCHIVE_KIND,
        ownerId,
        variables: { equipmentId: item.id },
        fileIds: [],
        label: `${archive ? "Restauration" : "Archivage"} : ${item.display_name}`,
      });
    toast({ tone: "info", title: archive ? "Archivage annulé" : "Restauration annulée" });
  }

  const noEquipmentAtAll = data.total === 0 && q === "" && !archived && queuedCreates.length === 0;

  return (
    <>
      {stale ? (
        <p className="text-sm text-muted-foreground" role="status">
          {offline ? "Hors ligne" : "Mise à jour impossible pour le moment"} : liste du{" "}
          {dateTimeFormat.format(new Date(query.dataUpdatedAt || data.fetchedAt))}.
        </p>
      ) : null}

      {noEquipmentAtAll ? null : (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <SearchField
            className="flex-1"
            label="Rechercher un équipement"
            placeholder="Nom, marque, modèle, n° de série"
            value={search}
            onChange={setSearch}
            autoComplete="off"
          />
          <Link
            href={equipmentHref(libraryId, !archived)}
            className={buttonVariants({ variant: archived ? "secondary" : "outline", size: "touch" })}
          >
            {archived ? "Masquer les archivés" : "Afficher les archivés"}
          </Link>
        </div>
      )}

      {queuedCreates.length > 0 ? (
        <section aria-labelledby="queued-title" className="flex flex-col gap-2">
          <h2 id="queued-title" className="text-lg font-semibold">
            En attente d&apos;envoi
          </h2>
          <CardList>
            {queuedCreates.map((item) => (
              <li key={item.id} className={cn(cardClass, "flex items-start gap-3 border-dashed")}>
                <CloudUpload aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <p className="font-medium">{item.label}</p>
                  <p className="text-sm text-muted-foreground">
                    {item.status === "sending"
                      ? "Enregistrement en cours"
                      : "Gardé sur cet appareil : il sera ajouté au retour du réseau."}
                  </p>
                </div>
              </li>
            ))}
          </CardList>
        </section>
      ) : null}

      {noEquipmentAtAll ? (
        <div className={cn(cardClass, "py-8 sm:p-8")}>
          <h2 className="text-xl font-semibold">Aucun équipement pour l&apos;instant</h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            Enregistrez vos fours, chambres froides et lave-vaisselle pour signaler une panne en quelques secondes.
          </p>
          {canManage ? (
            <Link
              href={libraryId ? `/equipements/nouveau?bibliotheque=${libraryId}` : "/equipements/nouveau"}
              className={buttonVariants({ size: "touch", className: "mt-6" })}
            >
              Ajouter un premier équipement
            </Link>
          ) : null}
        </div>
      ) : visible.length === 0 && queuedCreates.length === 0 ? (
        <div className={cn(cardClass, "py-8 sm:p-8")}>
          <h2 className="text-xl font-semibold">
            {q ? "Aucun équipement ne correspond" : "Aucun équipement ici"}
          </h2>
          <p className="mt-2 max-w-prose text-muted-foreground">
            {q
              ? "Vérifiez l'orthographe, ou cherchez par marque, modèle ou numéro de série."
              : "Les équipements archivés n'apparaissent qu'avec « Afficher les archivés »."}
          </p>
          {q ? (
            <Button variant="outline" size="touch" className="mt-6" onPress={() => setSearch("")}>
              Effacer la recherche
            </Button>
          ) : null}
        </div>
      ) : visible.length > 0 ? (
        <>
          <p ref={countRef} tabIndex={-1} className="text-sm text-muted-foreground outline-none" aria-live="polite">
            {total} équipement{total > 1 ? "s" : ""}
            {localSearch ? " dans la liste gardée sur cet appareil" : ""}
            {pages > 1 && !localSearch ? ` · page ${page} sur ${pages}` : ""}
          </p>
          <CardList
            className={cn(
              "transition-opacity sm:grid sm:grid-cols-2",
              query.isPlaceholderData && !localSearch && "opacity-60",
            )}
          >
            {visible.map(({ item, archivedNow }) => (
              <EquipmentRow
                key={item.id}
                item={item}
                archived={archivedNow}
                showPlace={showPlace}
                onArchive={
                  canManage && !archivedNow && item.allowed_actions.includes("archive")
                    ? () => void toggleArchive(item, true)
                    : undefined
                }
                onRestore={
                  canManage && archivedNow && (item.allowed_actions.includes("restore") || item.archived_at === null)
                    ? () => void toggleArchive(item, false)
                    : undefined
                }
              />
            ))}
          </CardList>
        </>
      ) : null}

      {pages > 1 && !localSearch ? (
        <nav aria-label="Pages" className="flex justify-between gap-4">
          {page > 1 ? (
            <Button variant="outline" size="touch" onPress={() => setPage(page - 1)}>
              Page précédente
            </Button>
          ) : (
            <span />
          )}
          {page < pages ? (
            <Button variant="outline" size="touch" onPress={() => setPage(page + 1)}>
              Page suivante
            </Button>
          ) : null}
        </nav>
      ) : null}
    </>
  );
}

function EquipmentRow({
  item,
  archived,
  showPlace,
  onArchive,
  onRestore,
}: {
  item: EquipmentSummary;
  archived: boolean;
  showPlace: boolean;
  onArchive?: () => void;
  onRestore?: () => void;
}) {
  const detail = equipmentDetail(item);
  const place = showPlace ? `${item.establishment.name} · ${item.library.name}` : item.library.name;
  const Icon = item.thermal_class === "COLD" ? Snowflake : Flame;
  return (
    <li className={cn(cardLinkClass, "items-start gap-3 p-0 sm:p-0", archived && "border-dashed bg-transparent")}>
      <Link
        href={`/equipements/${encodeURIComponent(item.id)}`}
        className="flex min-w-0 flex-1 items-start gap-4 rounded-xl p-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:p-5"
      >
        <span
          aria-hidden="true"
          className={cn(
            "flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted",
            archived ? "text-muted-foreground" : "text-foreground",
          )}
        >
          <Icon className="size-5" />
        </span>
        <span className="flex min-w-0 flex-col gap-1">
          <CardTitle className={cn("break-words", archived && "text-muted-foreground")}>{item.display_name}</CardTitle>
          <CardMeta>
            {THERMAL_LABEL[item.thermal_class]}
            {detail ? ` · ${detail}` : ""}
          </CardMeta>
          <CardMeta>{place}</CardMeta>
          {archived ? <StatusPill className="mt-1">Archivé</StatusPill> : null}
        </span>
      </Link>
      {onArchive ? (
        <Button
          variant="ghost"
          size="icon"
          className="m-2 size-11 shrink-0 bg-muted text-muted-foreground hover:text-foreground"
          aria-label={`Archiver ${item.display_name}`}
          onPress={onArchive}
        >
          <Archive aria-hidden="true" />
        </Button>
      ) : onRestore ? (
        <Button
          variant="outline"
          size="icon"
          className="m-2 size-11 shrink-0"
          aria-label={`Restaurer ${item.display_name}`}
          onPress={onRestore}
        >
          <ArchiveRestore aria-hidden="true" />
        </Button>
      ) : null}
    </li>
  );
}
