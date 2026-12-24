"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, ArchiveRestore, CloudUpload } from "lucide-react";

import { useOutbox } from "@/components/offline/offline-banner";
import { Button } from "@/components/ui/button";
import { buttonVariants } from "@/components/ui/button-variants";
import { EmptyState } from "@/components/ui/empty-state";
import { EquipmentIcon } from "@/components/ui/equipment-icon";
import { FilterChips } from "@/components/ui/filter-chips";
import { ListTools } from "@/components/ui/list-tools";
import { RowChevron, RowList, RowMeta, RowTitle, rowClass, rowLinkClass } from "@/components/ui/row-list";
import { SearchField } from "@/components/ui/search-field";
import { Status } from "@/components/ui/status";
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
  establishmentId,
  libraryId,
  libraries,
  archived,
  initial,
  canManage,
}: {
  organizationId: string;
  ownerId: string;
  establishmentId: string | undefined;
  libraryId: string | undefined;
  /** Bibliothèques de l'établissement : un filtre dès qu'il y en a plusieurs. */
  libraries: { id: string; name: string }[];
  archived: boolean;
  initial: EquipmentPage;
  canManage: boolean;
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

  const filters: EquipmentFilters = { establishmentId, libraryId, archived, q, page };
  const base: EquipmentFilters = { establishmentId, libraryId, archived, q: "", page: 1 };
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
      title: archive ? `« ${item.display_name} » archivé` : `« ${item.display_name} » restauré`,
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
        <ListTools
          search={
            <SearchField
              label="Rechercher un équipement"
              placeholder="Nom, marque, modèle, n° de série"
              value={search}
              onChange={setSearch}
              autoComplete="off"
            />
          }
        >
          {libraries.length > 1 ? (
            <FilterChips
              label="Filtrer par bibliothèque"
              items={[{ id: undefined, name: "Toutes" }, ...libraries].map((library) => ({
                key: library.id ?? "all",
                label: library.name,
                href: equipmentHref(library.id, archived),
                current: library.id === libraryId,
              }))}
            />
          ) : null}
        </ListTools>
      )}

      {queuedCreates.length > 0 ? (
        <section aria-labelledby="queued-title" className="flex flex-col gap-2">
          <h2 id="queued-title" className="text-lg font-bold">
            En attente d&apos;envoi
          </h2>
          <RowList>
            {queuedCreates.map((item) => (
              <li key={item.id} className={rowClass}>
                <CloudUpload aria-hidden="true" className="mx-3 size-6 shrink-0 text-muted-foreground" />
                <div className="min-w-0">
                  <RowTitle>{item.label}</RowTitle>
                  <RowMeta>
                    {item.status === "sending"
                      ? "Enregistrement en cours"
                      : "Gardé sur cet appareil : il sera ajouté au retour du réseau."}
                  </RowMeta>
                </div>
              </li>
            ))}
          </RowList>
        </section>
      ) : null}

      {noEquipmentAtAll ? (
        <EmptyState
          title="Aucun équipement pour l'instant"
          action={
            canManage ? (
              <Link
                href={libraryId ? `/equipements/nouveau?bibliotheque=${libraryId}` : "/equipements/nouveau"}
                className={buttonVariants({ variant: "outline", size: "touch" })}
              >
                Ajouter un premier équipement
              </Link>
            ) : undefined
          }
        >
          Enregistrez vos fours, chambres froides et lave-vaisselle pour signaler une panne en quelques secondes.
        </EmptyState>
      ) : visible.length === 0 && queuedCreates.length === 0 ? (
        <EmptyState
          title={q ? "Aucun équipement ne correspond" : "Aucun équipement ici"}
          action={
            q ? (
              <Button variant="outline" onPress={() => setSearch("")}>
                Effacer la recherche
              </Button>
            ) : undefined
          }
        >
          {q
            ? "Vérifiez l'orthographe, ou cherchez par marque, modèle ou numéro de série."
            : "Les équipements archivés n'apparaissent qu'avec « Voir les archivés »."}
        </EmptyState>
      ) : visible.length > 0 ? (
        <>
          <p ref={countRef} tabIndex={-1} className="-mb-2 text-sm text-muted-foreground outline-none" aria-live="polite">
            {total} équipement{total > 1 ? "s" : ""}
            {localSearch ? " dans la liste gardée sur cet appareil" : ""}
            {pages > 1 && !localSearch ? ` · page ${page} sur ${pages}` : ""}
          </p>
          <RowList className={cn("transition-opacity", query.isPlaceholderData && !localSearch && "opacity-60")}>
            {visible.map(({ item, archivedNow }) => (
              <EquipmentRow
                key={item.id}
                item={item}
                archived={archivedNow}
                onRestore={
                  canManage && archivedNow && (item.allowed_actions.includes("restore") || item.archived_at === null)
                    ? () => void toggleArchive(item, false)
                    : undefined
                }
              />
            ))}
          </RowList>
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

      {/* Voir les archivés est rare : un lien, après la liste. */}
      {noEquipmentAtAll ? null : (
        <Link
          href={equipmentHref(libraryId, !archived)}
          className="inline-flex min-h-11 items-center gap-2 self-start text-sm text-anchor"
        >
          <Archive aria-hidden="true" className="size-4" />
          {archived ? "Revenir aux équipements en service" : "Voir les archivés"}
        </Link>
      )}
    </>
  );
}

function EquipmentRow({
  item,
  archived,
  onRestore,
}: {
  item: EquipmentSummary;
  archived: boolean;
  onRestore?: () => void;
}) {
  const detail = equipmentDetail(item);
  const place = [THERMAL_LABEL[item.thermal_class], item.library.name].filter(Boolean).join(" · ");
  return (
    <li className="flex items-center">
      <Link href={`/equipements/${encodeURIComponent(item.id)}`} className={cn(rowLinkClass, "min-w-0 flex-1")}>
        <EquipmentIcon
          name={item.display_name}
          className={archived ? "text-muted-foreground" : undefined}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5 md:grid md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-6">
          <RowTitle className={archived ? "text-muted-foreground" : undefined}>{item.display_name}</RowTitle>
          <RowMeta className="truncate md:text-foreground">{detail || "Modèle non renseigné"}</RowMeta>
          <RowMeta className="truncate">{archived ? <Status tone="off">Archivé</Status> : place}</RowMeta>
        </span>
        <RowChevron />
      </Link>
      {/* Archiver se fait depuis la fiche de l'équipement (action rare) ; restaurer reste ici. */}
      {onRestore ? (
        <Button
          variant="outline"
          size="icon"
          className="mr-4 ml-1 sm:mr-3"
          aria-label={`Restaurer ${item.display_name}`}
          onPress={onRestore}
        >
          <ArchiveRestore aria-hidden="true" />
        </Button>
      ) : null}
    </li>
  );
}
