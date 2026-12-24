"use client";

import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { Camera, ChevronDown, CloudUpload, ImageIcon, LoaderCircle, Plus, Send, Undo2, Video, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { EquipmentDrawing } from "@/components/ui/equipment-icon";
import { TextField } from "@/components/ui/field";
import { SearchField } from "@/components/ui/search-field";
import { toast } from "@/components/ui/toaster";
import { DRAFT_KIND, type DraftVariables } from "@/lib/customer/draft-outbox";
import {
  estimateTravelFee,
  prepareRequest,
  sendRequest,
  uploadRequestPhoto,
  type Urgency,
} from "@/lib/customer/new-request-actions";
import { useIsOffline } from "@/lib/offline/connection";
import { cancelQueued, enqueue, restoreQueued, type OutboxItem } from "@/lib/offline/outbox";
import { pendingFiles } from "@/lib/offline/storage";
import { DOCUMENT_ACCEPT, DOCUMENT_MAX_BYTES } from "@/lib/technician/documents";
import { buttonVariants } from "@/components/ui/button-variants";
import { ChoiceCard } from "@/components/ui/choice-card";
import { cn } from "@/lib/utils";
import { compressPhoto } from "@/lib/photo-compression";
import { videoCapabilities } from "@/lib/video-actions";
import { checkVideo, uploadVideo, VIDEO_ACCEPT, type VideoCapabilities } from "@/lib/video-upload";
import { SearchRadar } from "@/components/customer/search-radar";

export type EquipmentOption = {
  id: string;
  name: string;
  thermalClass: "HOT" | "COLD";
  establishmentId: string;
  detail: string;
};
type CatalogOption = { id: string; name: string; thermalClass: "HOT" | "COLD" };

/** Délai pendant lequel l'envoi aux techniciens peut encore être annulé (la demande reste alors en brouillon). */
const GRACE_SECONDS = 10;

/** Brouillon repris depuis « Mes demandes » (`?brouillon=`). */
export type DraftPrefill = {
  id: string;
  establishmentId: string;
  equipmentId: string;
  urgency: Urgency;
  /** Heure de Paris, « AAAA-MM-JJTHH:MM ». */
  scheduledFor: string | null;
  description: string;
  attachmentCount: number;
};

const OTHER = "autre";
const MAX_PHOTOS = 10;
/** Vidéos par demande (ADR 0026) : comptent aussi dans les 10 pièces jointes. */
const MAX_VIDEOS = 3;

const URGENCIES: { value: Urgency; label: string; hint: string }[] = [
  { value: "URGENT", label: "Urgente", hint: "Le service est bloqué : un technicien au plus vite." },
  { value: "NORMAL", label: "Normale", hint: "La panne gêne mais le service continue." },
  { value: "SCHEDULED", label: "Planifiée", hint: "Passage à la date et à l'heure de votre choix." },
];

// Pannes fréquentes : un clic les ajoute à la description, pour taper le moins possible.
const SYMPTOMS: Record<"HOT" | "COLD", string[]> = {
  HOT: ["Ne chauffe plus", "Ne s'allume plus", "Disjoncte", "Fuite d'eau", "Bruit anormal", "Message d'erreur"],
  COLD: ["Ne refroidit plus", "Température trop haute", "Givre ou glace", "Fuite d'eau", "Bruit anormal", "Message d'erreur"],
};

const money = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

const pad = (n: number) => String(n).padStart(2, "0");
/** Date au format d'un champ « datetime-local » (heure locale). */
function localInput(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Après-demain 9 h : toujours au moins 24 h à l'avance (R04). */
function tomorrowNine(): string {
  const date = new Date();
  date.setDate(date.getDate() + 2);
  date.setHours(9, 0, 0, 0);
  return localInput(date);
}

/** Bornes d'une demande planifiée (R04, vérifiées par l'API) : de 24 h à 30 jours à l'avance. */
function scheduleBounds(): { min: string; max: string } {
  const now = Date.now();
  return { min: localInput(new Date(now + 24 * 3_600_000)), max: localInput(new Date(now + 30 * 86_400_000)) };
}

/** « Annuler » après « Garder le brouillon », puis « Rétablir » (ADR 0013, section 8). */
async function undoKeep(item: OutboxItem) {
  const removed = await cancelQueued(item.id);
  if (!removed) {
    toast({ tone: "info", title: "Déjà en cours d'enregistrement : le brouillon ne peut plus être annulé." });
    return;
  }
  toast({
    tone: "info",
    title: "Brouillon retiré de cet appareil",
    action: {
      label: "Rétablir",
      onAction: () => {
        void restoreQueued(removed).then(() => toast({ title: "Brouillon rétabli" }));
      },
    },
  });
}

/** Équipements proposés sans chercher : les plus souvent en demande (ordre de l'API). */
const EQUIPMENT_SHOWN = 4;
/** Résultats affichés pour une recherche ; au-delà, on invite à préciser. */
const EQUIPMENT_RESULTS = 6;
/** Types du catalogue proposés pour un nouvel équipement. */
const TYPE_RESULTS = 3;
/** Pannes fréquentes montrées d'emblée ; les autres se déplient. */
const SYMPTOMS_SHOWN = 3;

/** Texte comparé sans casse ni accents : « refrigerateur » trouve « Réfrigérateur ». */
const plain = (text: string) =>
  text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("fr").trim();

/** Choix unique en carte (bouton radio natif, toute la carte cliquable). */
/** Ligne « ajouter » d'une recherche : même hauteur et mêmes angles que les cartes de choix. */
const ADD_ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-xl border border-dashed border-input/60 px-4 py-2 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50";

function ChoiceRow(props: ComponentProps<typeof ChoiceCard>) {
  return (
    <li>
      <ChoiceCard {...props} />
    </li>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-3 font-heading text-xl font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

type FormProps = {
  establishments: { id: string; name: string }[];
  equipment: EquipmentOption[];
  catalog: CatalogOption[];
  initialEstablishmentId: string;
  initialEquipmentId: string | null;
  draft: DraftPrefill | null;
  /** Utilisateur connecté : propriétaire des actions mises en file sur cet appareil. */
  ownerId: string;
  canAddEquipment: boolean;
};

/**
 * Next.js garde en mémoire la page quittée : sans clé, un retour sur « Nouvelle demande » réafficherait
 * la saisie précédente. Le formulaire repart donc de zéro après un envoi, et quand les données changent.
 */
export function NewRequestForm(props: FormProps) {
  const router = useRouter();
  const [sentCount, setSentCount] = useState(0);
  // Demande envoyée ou page quittée pendant le délai : le formulaire repart de zéro au prochain affichage (Next.js
  // garde la page en mémoire : sans cela, un retour réafficherait l'écran de recherche). Pas de mise à jour d'état
  // pendant que la page est masquée : on la note, et la remise à zéro a lieu quand elle redevient visible.
  const resetOnShow = useRef(false);
  useLayoutEffect(() => {
    if (!resetOnShow.current) return;
    resetOnShow.current = false;
    setSentCount((count) => count + 1);
  }, []);
  // Le suivi (R03) prend le relais de l'écran de recherche.
  const onSent = useCallback(
    (requestId: string) => {
      resetOnShow.current = true;
      router.replace(`/demandes/${encodeURIComponent(requestId)}`);
    },
    [router],
  );
  const onLeft = useCallback(() => {
    resetOnShow.current = true;
  }, []);
  const dataKey = [
    props.draft?.id,
    props.initialEstablishmentId,
    props.initialEquipmentId,
    // Trié : l'ordre (les plus demandés d'abord) peut changer sans que la saisie soit perdue
    ...props.equipment.map((item) => item.id).sort(),
  ].join(":");
  return (
    <RequestForm
      key={`${dataKey}:${sentCount}`}
      {...props}
      onSent={onSent}
      onLeft={onLeft}
      onQueued={() => setSentCount((count) => count + 1)}
    />
  );
}

function RequestForm({
  establishments,
  equipment,
  catalog,
  initialEstablishmentId,
  initialEquipmentId,
  draft,
  ownerId,
  canAddEquipment,
  onSent,
  onLeft,
  onQueued,
}: FormProps & {
  /** Demande partie aux techniciens : ouvrir son suivi */
  onSent: (requestId: string) => void;
  /** Page quittée pendant le délai : la demande est partie, le formulaire repart de zéro */
  onLeft: () => void;
  onQueued: () => void;
}) {
  const offline = useIsOffline();
  const maxPhotos = MAX_PHOTOS - (draft?.attachmentCount ?? 0);
  const [establishmentId, setEstablishmentId] = useState(initialEstablishmentId);
  const here = equipment.filter((item) => item.establishmentId === establishmentId);
  const [choice, setChoice] = useState<string | null>(
    initialEquipmentId ?? (here.length === 1 ? here[0].id : null),
  );
  const [equipmentQuery, setEquipmentQuery] = useState("");
  // Sans recherche : les plus demandés, plus l'équipement choisi s'il n'en fait pas partie. Avec une recherche : les
  // équipements qui correspondent (tous les mots), puis de quoi en ajouter un nouveau.
  const needle = plain(equipmentQuery);
  const words = needle.split(/\s+/);
  const matches = needle
    ? here.filter((item) => {
        const text = plain(`${item.name} ${item.detail}`);
        return words.every((word) => text.includes(word));
      })
    : [];
  const frequent = here.slice(0, EQUIPMENT_SHOWN);
  const chosen = here.find((item) => item.id === choice);
  const shown = needle
    ? matches.slice(0, EQUIPMENT_RESULTS)
    : chosen && !frequent.includes(chosen)
      ? [chosen, ...frequent.slice(0, EQUIPMENT_SHOWN - 1)]
      : frequent;
  const newTypes = needle ? catalog.filter((type) => plain(type.name).includes(needle)).slice(0, TYPE_RESULTS) : [];
  const typedIsType = newTypes.some((type) => plain(type.name) === needle);
  const addingNew = here.length === 0 || choice === OTHER;
  const [newName, setNewName] = useState("");
  const [newThermal, setNewThermal] = useState<"HOT" | "COLD" | null>(null);
  const [newTypeId, setNewTypeId] = useState<string | null>(null);
  const [description, setDescription] = useState(draft?.description ?? "");
  const [urgency, setUrgency] = useState<Urgency>(draft?.urgency ?? "NORMAL");
  const [scheduledFor, setScheduledFor] = useState(() => draft?.scheduledFor ?? tomorrowNine());
  const [bounds] = useState(scheduleBounds);
  const [photos, setPhotos] = useState<File[]>([]);
  // Vidéos (ADR 0026) : seulement si l'API les accepte, envoyées en ligne après les photos
  const [videos, setVideos] = useState<File[]>([]);
  const [videoCaps, setVideoCaps] = useState<VideoCapabilities | null>(null);
  const videoRef = useRef<HTMLInputElement>(null);
  // Photos en cours de compression : l'envoi attend, sinon elles partiraient sans être jointes
  const [preparing, setPreparing] = useState(0);
  const [fee, setFee] = useState<{ key: string; cents: number | null } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState("");
  const [progress, setProgress] = useState("");
  const [sending, startSending] = useTransition();
  // Délai d'annulation : secondes restantes avant l'envoi aux techniciens, null hors délai.
  const [graceLeft, setGraceLeft] = useState<number | null>(null);
  const graceTimers = useRef<{ tick: number; send: number } | null>(null);
  // Demande en délai d'annulation (null hors délai), lue par les gestionnaires de sortie de page.
  const graceRequest = useRef<string | null>(null);
  // Envoi après le délai, puis ouverture du suivi : l'écran de recherche reste affiché.
  const [handingOff, setHandingOff] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const [cancelled, setCancelled] = useState(false);
  // Ce qui existe déjà côté API après un essai : rien n'est créé deux fois si l'on réessaie.
  const created = useRef<{ equipmentId: string | null; requestId: string | null; photos: Set<File> }>({
    equipmentId: null,
    requestId: draft?.id ?? null,
    // Photos et vidéos déjà jointes au brouillon
    photos: new Set(),
  });
  // Clés Idempotency-Key, stables d'un essai à l'autre (une réponse perdue ne crée pas de doublon) ;
  // le formulaire est recréé après un envoi réussi, avec de nouvelles clés.
  const keys = useRef<{ base: string; equipment: string; photos: WeakMap<File, string> } | null>(null);
  const keysFor = () => {
    keys.current ??= {
      base: crypto.randomUUID(),
      equipment: crypto.randomUUID(),
      photos: new WeakMap(),
    };
    return keys.current;
  };
  const photoKey = (photo: File) => {
    const { photos: map } = keysFor();
    const key = map.get(photo) ?? crypto.randomUUID();
    map.set(photo, key);
    return key;
  };
  useEffect(() => {
    if (offline || videoCaps) return;
    let active = true;
    void videoCapabilities().then((capabilities) => {
      if (active && capabilities?.enabled) setVideoCaps(capabilities);
    });
    return () => {
      active = false;
    };
  }, [offline, videoCaps]);
  /** L'équipement express précédent n'est plus le bon : le prochain sera une autre création, avec une autre clé. */
  const forgetNewEquipment = () => {
    created.current.equipmentId = null;
    keysFor().equipment = crypto.randomUUID();
  };
  const messageRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const ids = useId();

  // Frais de déplacement de l'établissement et de l'urgence choisis, relus à chaque changement.
  const feeKey = `${establishmentId}:${urgency}`;
  const INCOMPLETE = "Le formulaire est incomplet : corrigez les champs signalés.";
  // Une erreur disparaît dès que son champ change.
  const clear = (field: string) => {
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
    setMessage((current) => (current === INCOMPLETE ? "" : current));
  };
  useEffect(() => {
    let current = true;
    estimateTravelFee(establishmentId, urgency).then((cents) => {
      if (current) setFee({ key: `${establishmentId}:${urgency}`, cents });
    });
    return () => {
      current = false;
    };
  }, [establishmentId, urgency]);

  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

  const clearGraceTimers = () => {
    if (!graceTimers.current) return;
    window.clearInterval(graceTimers.current.tick);
    window.clearTimeout(graceTimers.current.send);
    graceTimers.current = null;
  };
  /**
   * L'écran de recherche dit au restaurateur que sa demande est partie : s'il quitte la page pendant le délai
   * (onglet fermé, application en arrière-plan, autre page), elle part tout de suite. `keepalive` laisse la requête
   * aboutir après la fermeture ; même clé que l'envoi normal, donc jamais d'envoi double.
   */
  const sendOnLeave = (requestId: string) => {
    clearGraceTimers();
    graceRequest.current = null;
    void fetch(`/bff/demandes/${encodeURIComponent(requestId)}/envoi`, {
      method: "POST",
      keepalive: true,
      headers: { "idempotency-key": `${keysFor().base}:submit` },
    }).catch(() => undefined);
  };
  const leaveRef = useRef({ sendOnLeave, onLeft });
  useEffect(() => {
    leaveRef.current = { sendOnLeave, onLeft };
  });
  // Autre page de l'application pendant le délai : envoi, puis formulaire vierge au retour.
  useEffect(
    () => () => {
      const requestId = graceRequest.current;
      if (!requestId) return;
      leaveRef.current.sendOnLeave(requestId);
      leaveRef.current.onLeft();
    },
    [],
  );
  // Onglet fermé ou application en arrière-plan pendant le délai : envoi, et le suivi s'ouvre au retour.
  const inGrace = graceLeft !== null;
  useEffect(() => {
    if (!inGrace) return;
    const leave = (event: Event) => {
      const requestId = graceRequest.current;
      // `pagehide` (onglet fermé, retour vers une autre page du navigateur) peut arriver page encore « visible ».
      if (!requestId || (event.type === "visibilitychange" && document.visibilityState === "visible")) return;
      leaveRef.current.sendOnLeave(requestId);
      setGraceLeft(null);
      setHandingOff(true);
      onSent(requestId);
    };
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", leave);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", leave);
    };
  }, [inGrace, onSent]);

  const thermal =
    (addingNew ? newThermal : here.find((item) => item.id === choice)?.thermalClass) ?? null;
  const [allSymptoms, setAllSymptoms] = useState(false);
  const symptoms = thermal ? SYMPTOMS[thermal] : [...new Set([...SYMPTOMS.HOT, ...SYMPTOMS.COLD])];

  const suggestions = useMemo(() => {
    const query = newName.trim().toLocaleLowerCase("fr");
    if (query.length < 2) return [];
    return catalog
      .filter((type) => type.name.toLocaleLowerCase("fr").includes(query))
      .filter((type) => type.name.toLocaleLowerCase("fr") !== query)
      .slice(0, 5);
  }, [catalog, newName]);

  const pickEquipment = (id: string) => {
    clear("equipment");
    setChoice(id);
    setEquipmentQuery("");
  };
  /** Nouvel équipement : type du catalogue (chaud ou froid déjà connu) ou nom saisi dans la recherche. */
  const startNew = (name: string, type?: CatalogOption) => {
    clear("equipment");
    setChoice(OTHER);
    setEquipmentQuery("");
    if (name === newName && !type) return;
    forgetNewEquipment();
    setNewName(name);
    setNewThermal(type?.thermalClass ?? null);
    setNewTypeId(type?.id ?? null);
  };

  const addSymptom = (symptom: string) => {
    clear("description");
    setDescription((text) => {
      // Un texte fait seulement de ponctuation (« . ») compte comme vide : sinon la description commence par « . ».
      const trimmed = text.trim().replace(/^[\s.,;:!?-]+$/, "");
      if (!trimmed) return `${symptom}. `;
      return `${trimmed}${/[.!?]$/.test(trimmed) ? "" : "."} ${symptom}. `;
    });
  };

  const changeEstablishment = (id: string) => {
    setEstablishmentId(id);
    clear("equipment");
    const list = equipment.filter((item) => item.establishmentId === id);
    setChoice(list.length === 1 ? list[0].id : null);
    forgetNewEquipment();
  };

  const addPhotos = async (files: FileList | null) => {
    if (!files) return;
    // Copie avant de vider le champ (qui vide aussi sa liste de fichiers) ; photos compressées une à une (mémoire)
    const chosen = Array.from(files);
    if (fileRef.current) fileRef.current.value = "";
    const accepted: File[] = [];
    const refused: string[] = [];
    setPreparing((count) => count + chosen.length);
    try {
      for (const original of chosen) {
        const file = await compressPhoto(original);
        if (file.size > DOCUMENT_MAX_BYTES) refused.push(`${file.name} dépasse 10 Mo`);
        else accepted.push(file);
      }
    } finally {
      setPreparing((count) => count - chosen.length);
    }
    setPhotos((current) => [...current, ...accepted].slice(0, Math.max(0, maxPhotos - videos.length)));
    setErrors((current) => {
      const next = { ...current };
      if (refused.length) next.photos = `${refused.join(", ")} : choisissez une photo moins lourde.`;
      else delete next.photos;
      return next;
    });
  };

  /** Vidéos choisies : format, taille et durée (45 s) vérifiés tout de suite, avant l'envoi. */
  const addVideos = async (files: FileList | null) => {
    if (!files || !videoCaps) return;
    const chosen = Array.from(files);
    if (videoRef.current) videoRef.current.value = "";
    const accepted: File[] = [];
    const refused: string[] = [];
    setPreparing((count) => count + chosen.length);
    try {
      for (const file of chosen) {
        const problem = await checkVideo(file, videoCaps);
        if (problem) refused.push(problem);
        else accepted.push(file);
      }
    } finally {
      setPreparing((count) => count - chosen.length);
    }
    setVideos((current) =>
      [...current, ...accepted].slice(0, Math.max(0, Math.min(MAX_VIDEOS, maxPhotos - photos.length))),
    );
    setErrors((current) => {
      const next = { ...current };
      if (refused.length) next.videos = refused.join(" ");
      else delete next.videos;
      return next;
    });
  };

  const submit = () => {
    if (preparing > 0) return;
    const nextErrors: Record<string, string> = {};
    if (addingNew) {
      if (!newName.trim()) nextErrors.equipment = "Indiquez l'équipement en panne (par exemple : chambre froide).";
      else if (!newThermal) nextErrors.equipment = "Précisez s'il produit du chaud ou du froid.";
    } else if (!choice) nextErrors.equipment = "Choisissez l'équipement en panne.";
    if (!description.trim()) nextErrors.description = "Décrivez la panne en quelques mots.";
    if (urgency === "SCHEDULED" && !scheduledFor) nextErrors.scheduled_for = "Choisissez la date et l'heure de passage.";
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setMessage(INCOMPLETE);
      return;
    }
    setMessage("");
    if (offline) {
      // Une vidéo ne se garde pas sur l'appareil (trop lourde) : elle part seulement en ligne
      if (videos.some((video) => !created.current.photos.has(video))) {
        setErrors({ videos: "Les vidéos s'envoient seulement en ligne." });
        setMessage(
          "Hors ligne : retirez les vidéos pour garder la demande sur l'appareil, ou attendez le retour du réseau.",
        );
        return;
      }
      void keepDraft();
      return;
    }

    startSending(async () => {
      setProgress("Enregistrement de la demande");
      const prepared = await prepareRequest({
        establishmentId,
        equipmentId: addingNew ? created.current.equipmentId : choice,
        newEquipment:
          addingNew && newThermal
            ? { name: newName, thermalClass: newThermal, catalogTypeId: newTypeId }
            : null,
        urgency,
        scheduledFor: urgency === "SCHEDULED" ? scheduledFor : null,
        description,
        requestId: created.current.requestId,
        keys: { equipment: keysFor().equipment, draft: `${keysFor().base}:draft` },
      });
      if (addingNew) created.current.equipmentId = prepared.equipmentId;
      created.current.requestId = prepared.requestId;
      if (!prepared.ok) {
        setProgress("");
        if (prepared.field) setErrors({ [prepared.field]: prepared.message });
        setMessage(prepared.message);
        return;
      }

      const pending = photos.filter((photo) => !created.current.photos.has(photo));
      for (const [index, photo] of pending.entries()) {
        setProgress(`Envoi des photos : ${index + 1} sur ${pending.length}`);
        const body = new FormData();
        body.set("file", photo, photo.name);
        const uploaded = await uploadRequestPhoto(prepared.requestId, body, photoKey(photo));
        if (!uploaded.ok) {
          setProgress("");
          setErrors({ photos: uploaded.message });
          setMessage(`${uploaded.message} Retirez cette photo ou réessayez.`);
          return;
        }
        created.current.photos.add(photo);
      }

      const pendingVideos = videos.filter((video) => !created.current.photos.has(video));
      for (const [index, video] of pendingVideos.entries()) {
        const step = pendingVideos.length > 1 ? ` ${index + 1} sur ${pendingVideos.length}` : "";
        setProgress(`Envoi de la vidéo${step}`);
        const uploaded = await uploadVideo(
          { kind: "request", id: prepared.requestId },
          video,
          {
            key: photoKey(video),
            onProgress: (ratio) => setProgress(`Envoi de la vidéo${step} : ${Math.round(ratio * 100)} %`),
          },
        );
        if (!uploaded.ok) {
          setProgress("");
          setErrors({ videos: uploaded.message });
          // Panne passagère : le message dit déjà de réessayer ; refus : la vidéo est à retirer ou à remplacer
          setMessage(
            uploaded.kind === "unavailable" ? uploaded.message : `${uploaded.message} Retirez cette vidéo ou réessayez.`,
          );
          return;
        }
        created.current.photos.add(video);
      }

      setProgress("");
      startGrace(prepared.requestId);
    });
  };

  /**
   * Le brouillon est enregistré, photos comprises : l'écran de recherche s'ouvre tout de suite (le restaurateur
   * voit sa demande partir), mais l'envoi aux techniciens n'a lieu qu'après le délai, pendant lequel
   * « Annuler la demande » rend la demande modifiable (elle reste en brouillon côté API).
   */
  const startGrace = (requestId: string) => {
    clearGraceTimers();
    graceRequest.current = requestId;
    setCancelled(false);
    setGraceLeft(GRACE_SECONDS);
    graceTimers.current = {
      tick: window.setInterval(() => setGraceLeft((left) => (left === null ? null : Math.max(1, left - 1))), 1000),
      send: window.setTimeout(() => confirmSend(requestId), GRACE_SECONDS * 1000),
    };
  };

  const confirmSend = (requestId: string) => {
    clearGraceTimers();
    graceRequest.current = null;
    setGraceLeft(null);
    // Prévenir les techniciens se confirme en ligne, jamais en file (ADR 0013).
    if (!navigator.onLine) {
      setMessage(
        "Connexion perdue : la demande n'est pas envoyée et reste dans vos brouillons. Renvoyez-la au retour du réseau.",
      );
      return;
    }
    setHandingOff(true);
    startSending(async () => {
      const sent = await sendRequest(requestId, `${keysFor().base}:submit`);
      if (sent.ok) {
        onSent(requestId);
        return;
      }
      setHandingOff(false);
      setMessage(sent.message);
    });
  };

  const cancelSend = () => {
    clearGraceTimers();
    graceRequest.current = null;
    setGraceLeft(null);
    // Confirmation affichée sous le bouton, pas en toast : sur mobile, un toast couvrirait le bouton à toucher ensuite.
    setCancelled(true);
  };

  // Après une annulation, le focus revient sur « Envoyer la demande ».
  const wasInGrace = useRef(false);
  useEffect(() => {
    if (graceLeft === null && wasInGrace.current && !sending) submitRef.current?.focus();
    wasInGrace.current = graceLeft !== null;
  }, [graceLeft, sending]);

  /**
   * Hors ligne (ADR 0013) : le brouillon et ses photos sont gardés sur l'appareil, puis enregistrés au retour
   * du réseau. L'envoi de la demande, lui, attend une connexion : il prévient les techniciens.
   */
  const keepDraft = async () => {
    const equipmentName = addingNew
      ? newName.trim()
      : (here.find((item) => item.id === choice)?.name ?? "équipement");
    const pending = photos.filter((photo) => !created.current.photos.has(photo));
    const queuedPhotos = await Promise.all(
      pending.map(async (photo) => {
        const fileId = crypto.randomUUID();
        await pendingFiles.put(fileId, photo);
        return { fileId, name: photo.name, type: photo.type, key: photoKey(photo) };
      }),
    );
    const variables: DraftVariables = {
      establishmentId,
      equipmentId: addingNew ? created.current.equipmentId : choice,
      newEquipment:
        addingNew && newThermal
          ? { name: newName, thermalClass: newThermal, catalogTypeId: newTypeId }
          : null,
      urgency,
      scheduledFor: urgency === "SCHEDULED" ? scheduledFor : null,
      description,
      requestId: created.current.requestId,
      keys: { equipment: keysFor().equipment, draft: `${keysFor().base}:draft` },
      photos: queuedPhotos,
    };
    const item = await enqueue({
      kind: DRAFT_KIND,
      ownerId,
      variables,
      fileIds: queuedPhotos.map((photo) => photo.fileId),
      label: `Demande : ${equipmentName}`,
    });
    onQueued();
    toast({
      title: "Brouillon gardé sur cet appareil",
      description: "Il sera enregistré au retour du réseau ; vous pourrez alors envoyer la demande.",
      action: { label: "Annuler", onAction: () => void undoKeep(item as OutboxItem) },
    });
  };

  const feeShown = fee?.key === feeKey ? fee.cents : undefined;

  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
      className="flex flex-col gap-10"
    >
      {message ? (
        <div
          ref={messageRef}
          tabIndex={-1}
          role="alert"
          className="rounded-md border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive outline-none"
        >
          {message}
        </div>
      ) : null}

      {/* Pendant le délai d'annulation, la saisie est figée : une modification ne partirait pas. */}
      <fieldset disabled={graceLeft !== null} className="contents">
      {establishments.length > 1 ? (
        <Section title="Établissement">
          <ul className="flex flex-col gap-2">
            {establishments.map((item) => (
              <ChoiceRow
                key={item.id}
                name="establishment"
                value={item.id}
                checked={establishmentId === item.id}
                onChange={changeEstablishment}
              >
                <span className="font-medium">{item.name}</span>
              </ChoiceRow>
            ))}
          </ul>
        </Section>
      ) : null}

      <Section title="Équipement en panne">
        {here.length > EQUIPMENT_SHOWN || (here.length > 0 && canAddEquipment) ? (
          <SearchField
            label={canAddEquipment ? "Rechercher ou ajouter un équipement" : "Rechercher un équipement"}
            placeholder={canAddEquipment ? "Rechercher ou ajouter" : "Nom ou marque"}
            alwaysOpen
            value={equipmentQuery}
            onChange={setEquipmentQuery}
            // Entrée choisit le seul résultat, et n'envoie jamais le formulaire
            onSubmit={() => {
              if (matches.length === 1) pickEquipment(matches[0].id);
            }}
            autoComplete="off"
          />
        ) : null}
        {here.length > 0 ? (
          <div className="flex flex-col gap-2">
            {shown.length > 0 && (needle || here.length > EQUIPMENT_SHOWN) ? (
              <p className="text-sm font-medium text-muted-foreground">
                {needle ? "Vos équipements" : "Les plus souvent en demande"}
              </p>
            ) : null}
            <ul className="flex flex-col gap-1.5">
              {shown.map((item) => (
                <ChoiceRow
                  key={item.id}
                  name="equipment"
                  value={item.id}
                  checked={choice === item.id}
                  onChange={pickEquipment}
                  className="min-h-12 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <EquipmentDrawing name={item.name} className="size-7 text-muted-foreground" />
                    <span className="shrink-0">{item.name}</span>
                    {item.detail ? (
                      <span className="truncate text-sm font-normal text-muted-foreground">{item.detail}</span>
                    ) : null}
                  </span>
                </ChoiceRow>
              ))}
            </ul>
            <p role="status" className="text-sm text-muted-foreground empty:hidden">
              {needle && matches.length === 0
                ? `Aucun de vos équipements ne correspond à « ${equipmentQuery.trim()} ».`
                : matches.length > EQUIPMENT_RESULTS
                  ? `${matches.length - EQUIPMENT_RESULTS} de plus : précisez votre recherche.`
                  : null}
            </p>
            {needle && canAddEquipment ? (
              <div role="group" aria-label="Ajouter un nouvel équipement" className="mt-2 flex flex-col gap-1.5">
                <p className="text-sm font-medium text-muted-foreground">Nouvel équipement</p>
                {newTypes.map((type) => (
                  <button key={type.id} type="button" onClick={() => startNew(type.name, type)} className={ADD_ROW}>
                    <Plus aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 truncate">{type.name}</span>
                  </button>
                ))}
                {typedIsType ? null : (
                  <button type="button" onClick={() => startNew(equipmentQuery.trim())} className={ADD_ROW}>
                    <Plus aria-hidden="true" className="size-5 shrink-0 text-muted-foreground" />
                    <span className="min-w-0 truncate">Ajouter « {equipmentQuery.trim()} »</span>
                  </button>
                )}
              </div>
            ) : null}
            {!needle && canAddEquipment && choice !== OTHER ? (
              <Button type="button" variant="ghost" size="touch" className="self-start px-3 text-base" onPress={() => startNew(newName)}>
                <Plus aria-hidden="true" className="size-5" />
                Nouvel équipement
              </Button>
            ) : null}
          </div>
        ) : null}

        {addingNew && canAddEquipment ? (
          <div className="flex flex-col gap-4">
            <TextField
              label={here.length > 0 ? "Nouvel équipement" : "Quel équipement ?"}
              description={"Il sera ajouté à vos équipements."}
              placeholder="Chambre froide, four, lave-vaisselle…"
              value={newName}
              onChange={(value) => {
                clear("equipment");
                setNewName(value);
                setNewTypeId(null);
              }}
              errorMessage={errors.equipment}
              autoComplete="off"
            />
            {suggestions.length > 0 ? (
              <div className="flex flex-wrap gap-2" aria-label="Suggestions du catalogue" role="group">
                {suggestions.map((type) => (
                  <Button
                    key={type.id}
                    type="button"
                    variant="outline"
                    size="lg"
                    className="min-h-11"
                    onPress={() => {
                      clear("equipment");
                      setNewName(type.name);
                      setNewThermal(type.thermalClass);
                      setNewTypeId(type.id);
                    }}
                  >
                    {type.name}
                  </Button>
                ))}
              </div>
            ) : null}
            <div role="radiogroup" aria-label="Chaud ou froid" className="grid grid-cols-2 gap-2">
              {(
                [
                  ["HOT", "Chaud", "four, friteuse…"],
                  ["COLD", "Froid", "frigo, glaçons…"],
                ] as const
              ).map(([value, label, hint]) => (
                <label
                  key={value}
                  className={cn(
                    "flex min-h-14 cursor-pointer items-center gap-3 rounded-md border px-3 py-2 has-focus-visible:ring-2 has-focus-visible:ring-ring",
                    newThermal === value ? "border-primary bg-accent" : "border-border hover:bg-accent",
                  )}
                >
                  <input
                    type="radio"
                    name="thermal_class"
                    value={value}
                    checked={newThermal === value}
                    onChange={() => {
                      clear("equipment");
                      setNewThermal(value);
                      setNewTypeId(null);
                    }}
                    className="size-5 shrink-0 accent-primary outline-none"
                  />
                  <span>
                    <span className="block font-medium">{label}</span>
                    <span className="block text-sm text-muted-foreground">{hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        {here.length === 0 && !canAddEquipment ? (
          <p className="text-muted-foreground">
            Aucun équipement n&apos;est enregistré dans cet établissement, et votre
            rôle ne permet pas d&apos;en ajouter. Demandez à un responsable de
            l&apos;ajouter.
          </p>
        ) : null}
        {!addingNew && errors.equipment ? (
          <p className="text-sm text-destructive">
            {errors.equipment}
          </p>
        ) : null}
      </Section>

      <Section title="Que se passe-t-il ?">
        <div className="flex flex-wrap gap-2" role="group" aria-label="Pannes fréquentes">
          {(allSymptoms ? symptoms : symptoms.slice(0, SYMPTOMS_SHOWN)).map((symptom) => (
            <Button
              key={symptom}
              type="button"
              variant="outline"
              size="lg"
              className="min-h-11"
              onPress={() => addSymptom(symptom)}
            >
              {symptom}
            </Button>
          ))}
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="min-h-11"
            aria-expanded={allSymptoms}
            onPress={() => setAllSymptoms((open) => !open)}
          >
            {allSymptoms ? "Moins de choix" : "Autres pannes"}
            <ChevronDown aria-hidden="true" className={cn("transition-transform", allSymptoms && "rotate-180")} />
          </Button>
        </div>
        <TextField
          label="Description"
          description="Ce que vous constatez, depuis quand, un code d'erreur s'il s'affiche."
          multiline
          value={description}
          onChange={(value) => {
            clear("description");
            setDescription(value);
          }}
          errorMessage={errors.description}
          maxLength={4000}
        />
      </Section>

      <Section title="Urgence">
        <ul className="flex flex-col gap-2">
          {URGENCIES.map((item) => (
            <ChoiceRow
              key={item.value}
              name="urgency"
              value={item.value}
              checked={urgency === item.value}
              onChange={(value) => setUrgency(value as Urgency)}
            >
              <span className="block font-medium">{item.label}</span>
              <span className="block text-sm text-muted-foreground">{item.hint}</span>
            </ChoiceRow>
          ))}
        </ul>
        {urgency === "SCHEDULED" ? (
          <div className="flex flex-col gap-2">
            <label htmlFor={`${ids}-date`} className="text-sm font-medium">
              Date et heure souhaitées
            </label>
            <input
              id={`${ids}-date`}
              type="datetime-local"
              suppressHydrationWarning
              min={bounds.min}
              max={bounds.max}
              value={scheduledFor}
              onChange={(event) => {
                clear("scheduled_for");
                setScheduledFor(event.target.value);
              }}
              aria-invalid={Boolean(errors.scheduled_for) || undefined}
              aria-describedby={errors.scheduled_for ? `${ids}-date-aide ${ids}-date-erreur` : `${ids}-date-aide`}
              className="block h-12 w-full min-w-0 rounded-xl border border-input bg-card px-5 text-base outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20 aria-invalid:border-destructive transition-[border-color,box-shadow] duration-200 hover:border-foreground/60"
            />
            <p id={`${ids}-date-aide`} className="text-sm text-muted-foreground">
              Au moins 24 h à l&apos;avance, au plus 30 jours.
            </p>
            {errors.scheduled_for ? (
              <p id={`${ids}-date-erreur`} className="text-sm text-destructive">
                {errors.scheduled_for}
              </p>
            ) : null}
          </div>
        ) : null}
      </Section>

      <Section title={videoCaps ? "Photos et vidéos" : "Photos"}>
        <p className="-mt-2 text-sm text-muted-foreground">
          Facultatif : la plaque signalétique, le message d&apos;erreur
          {videoCaps ? `, une vidéo du bruit ou de la fuite (${videoCaps.maxDurationS} secondes au plus)` : ""}.
        </p>
        {photos.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {photos.map((photo, index) => (
              <li
                key={`${photo.name}-${index}`}
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-card py-1 pr-1 pl-4 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
              >
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <ImageIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{photo.name}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Retirer ${photo.name}`}
                  isDisabled={sending}
                  onPress={() => setPhotos((current) => current.filter((item) => item !== photo))}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        {videos.length > 0 ? (
          <ul className="flex flex-col gap-2">
            {videos.map((video, index) => (
              <li
                key={`${video.name}-${index}`}
                className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-card py-1 pr-1 pl-4 motion-safe:animate-in motion-safe:fade-in motion-safe:zoom-in-95"
              >
                <span className="flex min-w-0 items-center gap-2 text-sm">
                  <Video aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{video.name}</span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  aria-label={`Retirer ${video.name}`}
                  isDisabled={sending}
                  onPress={() => setVideos((current) => current.filter((item) => item !== video))}
                >
                  <X aria-hidden="true" />
                </Button>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="flex flex-wrap gap-3">
        {photos.length + videos.length < maxPhotos ? (
          <div>
            <input
              ref={fileRef}
              id={`${ids}-fichiers`}
              type="file"
              multiple
              accept={DOCUMENT_ACCEPT}
              className="peer sr-only"
              onChange={(event) => void addPhotos(event.target.files)}
            />
            <label
              htmlFor={`${ids}-fichiers`}
              className={buttonVariants({
                variant: "outline",
                size: "touch",
                // Bordure pleine : la bordure atténuée de « outline » passait presque inaperçue sur le fond.
                className: "cursor-pointer border-foreground/40 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
              })}
            >
              <Camera aria-hidden="true" className="size-4" />
              Ajouter des photos
            </label>
          </div>
        ) : null}
        {videoCaps && videos.length < MAX_VIDEOS && photos.length + videos.length < maxPhotos ? (
          <div>
            <input
              ref={videoRef}
              id={`${ids}-videos`}
              type="file"
              multiple
              accept={VIDEO_ACCEPT}
              disabled={offline}
              className="peer sr-only"
              onChange={(event) => void addVideos(event.target.files)}
            />
            <label
              htmlFor={`${ids}-videos`}
              aria-disabled={offline}
              className={buttonVariants({
                variant: "outline",
                size: "touch",
                className: cn(
                  "cursor-pointer border-foreground/40 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50",
                  offline && "pointer-events-none opacity-50",
                ),
              })}
            >
              <Video aria-hidden="true" className="size-4" />
              Ajouter une vidéo
            </label>
          </div>
        ) : null}
        </div>
        {preparing > 0 ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle aria-hidden="true" className="size-4 motion-safe:animate-spin" />
            Préparation…
          </p>
        ) : null}
        {errors.photos ? <p className="text-sm text-destructive">{errors.photos}</p> : null}
        {errors.videos ? <p className="text-sm text-destructive">{errors.videos}</p> : null}
      </Section>
      </fieldset>

      {graceLeft !== null || handingOff ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="search-title"
          className="fixed inset-0 z-50 overflow-y-auto bg-background"
        >
          <div className="mx-auto flex min-h-full w-full max-w-2xl flex-col justify-center px-4 py-12 sm:px-8">
            <SearchRadar
              establishment={establishments.find((item) => item.id === establishmentId)?.name ?? "votre établissement"}
              priceIncreased={false}
            >
              {/* Délai d'annulation : le bouton disparaît quand la demande part réellement. */}
              {graceLeft !== null ? (
                <Button type="button" variant="outline" size="touch" autoFocus onPress={cancelSend}>
                  <Undo2 aria-hidden="true" data-icon="inline-start" />
                  Annuler la demande
                </Button>
              ) : null}
            </SearchRadar>
          </div>
        </div>
      ) : null}
      {(
      <div className="flex flex-col gap-3 border-t border-border pt-6">
        {/* Le prix est lu au moment d'envoyer : il est posé contre le bouton, pas dans la section Urgence. */}
        <p className="text-sm sm:text-right" aria-live="polite">
          {feeShown === undefined && offline ? (
            <span className="text-muted-foreground">
              Frais de déplacement affichés au retour du réseau, avant l&apos;envoi.
            </span>
          ) : feeShown === undefined ? (
            <span className="text-muted-foreground">Calcul des frais de déplacement…</span>
          ) : feeShown === null ? (
            <span className="text-muted-foreground">
              Les frais de déplacement seront calculés à l&apos;envoi.
            </span>
          ) : (
            <>
              Frais de déplacement :{" "}
              <span className="font-medium">{money.format(feeShown / 100)}</span>
            </>
          )}
        </p>
        <Button
          ref={submitRef}
          type="submit"
          size="touch"
          isDisabled={sending || preparing > 0}
          aria-describedby={cancelled && !sending ? `${ids}-annule` : undefined}
          className="w-full sm:w-auto sm:self-end"
        >
          {sending ? (
            <>
              <LoaderCircle aria-hidden="true" data-icon="inline-start" className="animate-spin" />
              {progress || "Envoi en cours"}
            </>
          ) : offline ? (
            <>
              <CloudUpload aria-hidden="true" data-icon="inline-start" />
              Garder le brouillon
            </>
          ) : (
            <>
              <Send aria-hidden="true" data-icon="inline-start" />
              Envoyer la demande
            </>
          )}
        </Button>
        {cancelled && !sending ? (
          <p id={`${ids}-annule`} className="text-sm font-medium sm:text-right">
            Envoi annulé : la demande reste dans vos brouillons. Modifiez-la puis renvoyez-la, ou reprenez-la plus
            tard depuis « Mes demandes ».
          </p>
        ) : null}
        <p className="text-sm text-muted-foreground sm:text-right" aria-live="polite">
          {sending
            ? progress
            : offline
              ? "Connexion nécessaire pour envoyer la demande. Le brouillon sera enregistré au retour du réseau ; vous l'enverrez ensuite depuis « Mes demandes »."
              : null}
        </p>
      </div>
      )}
    </form>
  );
}
