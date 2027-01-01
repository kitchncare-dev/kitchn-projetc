"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Camera, ChevronDown, CloudUpload, ImageIcon, Minus, Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { choiceCardClass } from "@/components/ui/choice-card";
import { Checkbox } from "@/components/ui/checkbox";
import { TextField } from "@/components/ui/field";
import { toast } from "@/components/ui/toaster";
import { PLATE_HINT, PlateButton, PlateDetails, PlateStatus, PlateSuggestion } from "@/components/customer/plate-scan";
import { MediaPicker } from "@/components/ui/media-picker";
import {
  EQUIPMENT_KEY,
  MAX_QUANTITY,
  brandSuggestionsKey,
  catalogTypeKey,
  type ThermalClass,
} from "@/lib/customer/equipment";
import { addEquipmentDocument } from "@/lib/customer/equipment-detail-actions";
import {
  createEquipment,
  type AttributeValue,
  type EquipmentFields,
  type NewEquipmentInput,
} from "@/lib/customer/equipment-actions";
import { EQUIPMENT_CREATE_KIND, type EquipmentCreateVariables } from "@/lib/customer/equipment-outbox";
import { bffGet } from "@/lib/offline/bff";
import { useIsOffline } from "@/lib/offline/connection";
import { enqueue } from "@/lib/offline/outbox";
import { pendingFiles } from "@/lib/offline/storage";
import { compressPhoto } from "@/lib/photo-compression";
import { keptDetails, mergeDetails, mergePlate, type PlateDetail, type PlateField, type PlateValues } from "@/lib/plate/plate-merge";
import { warmCodeReader, type PlateRead } from "@/lib/plate/read-plate";
import { usePlateScan } from "@/lib/plate/use-plate-scan";
import { DOCUMENT_MAX_BYTES } from "@/lib/technician/documents";
import { cn } from "@/lib/utils";

// Formulaire R11 (ADR 0013 : action « en file »). En ligne, l'ajout part tout de suite et les refus de l'API
// s'affichent sous les champs ; hors ligne (ou service indisponible), il est gardé sur l'appareil et part au
// retour du réseau, avec la même clé Idempotency-Key : jamais de doublon. La photo facultative (demande du
// propriétaire, 2026-12-23) est jointe à la fiche juste après l'ajout, ou gardée avec lui dans la file.
// Plaque signalétique (F32, ADR 0030) : demandée en premier, facultative ; lue pendant que la personne continue.

type Option = { id: string; name: string };
type CatalogOption = Option & { thermalClass: ThermalClass };

type TypeAttribute = {
  code: string;
  label: string;
  value_type: "TEXT" | "NUMBER" | "BOOLEAN" | "ENUM";
  unit: string | null;
  allowed_values: string[] | null;
  is_required: boolean;
};
type TypeDetail = { id: string; attributes: TypeAttribute[] };
type Brand = { id: string; name: string };

const inputClass =
  "block h-12 w-full min-w-0 rounded-xl border border-input bg-card px-5 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-4 focus-visible:ring-ring/20 aria-invalid:border-destructive transition-[border-color,box-shadow] duration-200 hover:border-foreground/60";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-3 font-heading text-xl font-semibold">{title}</legend>
      {children}
    </fieldset>
  );
}

function ChoiceRow({
  name,
  checked,
  onChange,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  children: ReactNode;
}) {
  return (
    <li>
      <label
        className={choiceCardClass(checked)}
      >
        <input
          type="radio"
          name={name}
          checked={checked}
          onChange={onChange}
          className="size-5 shrink-0 accent-primary outline-none"
        />
        <span className="min-w-0 flex-1 font-medium">{children}</span>
      </label>
    </li>
  );
}

/** Valeur de caractéristique saisie → valeur de l'API (nombre, oui/non, texte) ; `undefined` si vide. */
function attributeValue(attribute: TypeAttribute, raw: string | boolean | undefined): AttributeValue | undefined {
  if (attribute.value_type === "BOOLEAN") return raw === true ? true : raw === false ? false : undefined;
  const text = typeof raw === "string" ? raw.trim() : "";
  if (!text) return undefined;
  if (attribute.value_type === "NUMBER") {
    const number = Number(text.replace(",", "."));
    return Number.isFinite(number) ? number : text;
  }
  return text;
}

/** Champ refusé par l'API → champ du formulaire. */
function formField(apiField: string | undefined): string {
  if (!apiField) return "form";
  if (apiField.startsWith("attributes.")) return apiField;
  if (["equipment_type_id", "custom_type_name"].includes(apiField)) return "type";
  if (["brand_id", "custom_brand_name"].includes(apiField)) return "brand";
  if (apiField.startsWith("common.")) return formField(apiField.slice("common.".length));
  return apiField;
}

export function NewEquipmentForm({
  ownerId,
  establishment,
  severalEstablishments,
  libraries,
  catalog,
  initialLibraryId,
  canCreateLibrary,
}: {
  ownerId: string;
  /** Établissement courant : l'équipement y est ajouté. */
  establishment: Option;
  /** Plusieurs établissements : le formulaire rappelle lequel reçoit l'équipement. */
  severalEstablishments: boolean;
  /** Bibliothèques de cet établissement. */
  libraries: Option[];
  catalog: CatalogOption[];
  initialLibraryId: string | null;
  canCreateLibrary: boolean;
}) {
  const router = useRouter();
  const client = useQueryClient();
  const offline = useIsOffline();
  const [sending, startSending] = useTransition();
  const key = useRef<string | null>(null);

  const here = libraries;
  const [chosenLibrary, setChosenLibrary] = useState<string | null>(initialLibraryId);
  const libraryId = here.find((library) => library.id === chosenLibrary)?.id ?? here[0]?.id ?? null;

  const [typeName, setTypeName] = useState("");
  const [typeId, setTypeId] = useState<string | null>(null);
  const [thermal, setThermal] = useState<ThermalClass | null>(null);
  const [values, setValues] = useState<Record<string, string | boolean>>({});
  const [quantity, setQuantity] = useState(1);
  const [moreOpen, setMoreOpen] = useState(false);
  const [name, setName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [brandId, setBrandId] = useState<string | null>(null);
  const [model, setModel] = useState("");
  const [serial, setSerial] = useState("");
  const [power, setPower] = useState("");
  const [location, setLocation] = useState("");
  // Plaque : première étape, puis lecture en arrière-plan
  const [step, setStep] = useState<"plate" | "form">("plate");
  const plate = usePlateScan();
  const [fromPlate, setFromPlate] = useState<PlateValues>({});
  const [suggested, setSuggested] = useState<PlateValues>({});
  const [plateBrand, setPlateBrand] = useState<Option | null>(null);
  const [details, setDetails] = useState<PlateDetail[]>([]);
  const readDetails = useRef<PlateDetail[]>([]);
  const typed = useRef<PlateValues>({});
  const formTop = useRef<HTMLDivElement>(null);
  // Photo (un seul appareil) : compressée au choix, jointe après l'ajout
  const [photo, setPhoto] = useState<File | null>(null);
  const [preparing, setPreparing] = useState(false);
  const photoButton = useRef<HTMLButtonElement>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const errorRef = useRef<HTMLParagraphElement>(null);
  const [queued, setQueued] = useState<string | null>(null);
  const queuedRef = useRef<HTMLParagraphElement>(null);

  const clear = (field: string) =>
    setErrors((current) => {
      if (!current[field] && !current.form) return current;
      const rest = { ...current };
      delete rest[field];
      delete rest.form;
      return rest;
    });

  // Suggestions du catalogue à la saisie ; un nom identique à un type du catalogue le choisit.
  const suggestions = useMemo(() => {
    const query = typeName.trim().toLocaleLowerCase("fr");
    if (query.length < 2 || typeId) return [];
    return catalog.filter((type) => type.name.toLocaleLowerCase("fr").includes(query)).slice(0, 6);
  }, [catalog, typeName, typeId]);

  function chooseType(type: CatalogOption) {
    clear("type");
    setTypeName(type.name);
    setTypeId(type.id);
    setThermal(type.thermalClass);
    setValues({});
  }

  useEffect(warmCodeReader, []);

  // La lecture finit pendant la saisie : elle compare avec ce qui est à l'écran à ce moment-là
  useEffect(() => {
    typed.current = { type: typeName, brand: brandName, model, serial, power };
  }, [typeName, brandName, model, serial, power]);

  /** Champ modifié à la main : il n'est plus « lu sur la plaque », et sa proposition disparaît. */
  function edited(field: PlateField) {
    setFromPlate((current) => ({ ...current, [field]: undefined }));
    setSuggested((current) => ({ ...current, [field]: undefined }));
  }

  function applyPlateValue(field: PlateField, value: string, brand: Option | null = plateBrand) {
    if (field === "type") {
      const type = catalog.find((item) => item.name === value);
      if (type) chooseType(type);
    }
    if (field === "brand") {
      clear("brand");
      setBrandName(value);
      setBrandId(brand?.name === value ? brand.id : null);
    }
    if (field === "model") setModel(value);
    if (field === "serial") setSerial(value);
    if (field === "power") setPower(value);
    setFromPlate((current) => ({ ...current, [field]: value }));
    setSuggested((current) => ({ ...current, [field]: undefined }));
  }

  function onPlateRead({ values: read, details: found = [], brandId: id }: PlateRead) {
    const brand = id && read.brand ? { id, name: read.brand } : null;
    if (brand) setPlateBrand(brand);
    const known = { ...read, type: catalog.some((item) => item.name === read.type) ? read.type : undefined };
    const { fill, suggest } = mergePlate(typed.current, known);
    for (const [field, value] of Object.entries(fill)) applyPlateValue(field as PlateField, value, brand);
    setSuggested((current) => ({ ...current, ...suggest }));
    if (found.length > 0) {
      const previous = readDetails.current;
      readDetails.current = found;
      setDetails((current) => mergeDetails(current, found, previous));
    }
    if (found.length > 0 || [fill, suggest].some((values) => Object.keys(values).some((field) => field !== "type"))) setMoreOpen(true);
  }

  function scanPlate(file: File) {
    setSuggested({});
    plate.scan(file, onPlateRead);
    openForm();
  }

  function openForm() {
    setStep("form");
    setQueued(null);
    requestAnimationFrame(() => formTop.current?.focus());
  }

  // Caractéristiques attendues du type choisi, gardées dans le cache client (utilisables hors ligne).
  const detail = useQuery({
    queryKey: catalogTypeKey(typeId ?? "none"),
    queryFn: ({ signal }) => bffGet<TypeDetail>(`/bff/catalogue/types/${encodeURIComponent(typeId ?? "")}`, signal),
    enabled: typeId !== null,
    staleTime: 60 * 60 * 1000,
  });
  const attributes = typeId ? (detail.data?.attributes ?? []) : [];
  const required = attributes.filter((attribute) => attribute.is_required);
  const optional = attributes.filter((attribute) => !attribute.is_required);
  const detailMissing = typeId !== null && !detail.data;

  // Marques proposées à la saisie (en ligne seulement ; sinon la marque saisie est gardée telle quelle).
  const [brandQuery, setBrandQuery] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setBrandQuery(brandName.trim()), 250);
    return () => clearTimeout(timer);
  }, [brandName]);
  const brands = useQuery({
    queryKey: brandSuggestionsKey(typeId, brandQuery),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({ q: brandQuery });
      if (typeId) params.set("type", typeId);
      return bffGet<{ items: Brand[] }>(`/bff/catalogue/marques?${params}`, signal);
    },
    enabled: brandQuery.length >= 2 && brandId === null && !offline,
    staleTime: 5 * 60 * 1000,
  });
  const brandSuggestions = (brands.data?.items ?? [])
    .filter((brand) => brand.name.toLocaleLowerCase("fr") !== brandName.trim().toLocaleLowerCase("fr"))
    .slice(0, 5);

  async function choosePhoto(file: File | undefined) {
    if (!file) return;
    clear("photo");
    if (file.type && !file.type.startsWith("image/"))
      return setErrors((current) => ({ ...current, photo: "Choisissez une photo (JPEG, PNG, WebP ou HEIC)." }));
    setPreparing(true);
    try {
      const compressed = await compressPhoto(file);
      if (compressed.size > DOCUMENT_MAX_BYTES)
        setErrors((current) => ({ ...current, photo: "Cette photo dépasse 10 Mo : choisissez-en une moins lourde." }));
      else setPhoto(compressed);
    } finally {
      setPreparing(false);
    }
  }

  const needsLibrary = libraryId === null;
  const blocked = needsLibrary && !canCreateLibrary;

  function fields(): EquipmentFields {
    const result: EquipmentFields = {};
    if (typeId) result.equipment_type_id = typeId;
    else {
      result.custom_type_name = typeName.trim();
      if (thermal) result.thermal_class = thermal;
    }
    const text = (value: string) => value.trim() || undefined;
    result.name = text(name);
    const brand = text(brandName);
    if (brandId && brand) result.brand_id = brandId;
    else if (brand) result.custom_brand_name = brand;
    result.model = text(model);
    if (quantity === 1) result.serial_number = text(serial);
    if (text(power)) result.power_kw = Number(power.trim().replace(",", "."));
    result.location_in_establishment = text(location);
    const kept = keptDetails(details);
    if (kept.length > 0) result.plate_details = kept;
    if (typeId) {
      const picked: Record<string, AttributeValue> = {};
      for (const attribute of attributes) {
        const value = attributeValue(attribute, values[attribute.code]);
        if (value !== undefined) picked[attribute.code] = value;
      }
      if (Object.keys(picked).length > 0) result.attributes = picked;
    }
    return Object.fromEntries(Object.entries(result).filter(([, value]) => value !== undefined)) as EquipmentFields;
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (!typeName.trim()) found.type = "Indiquez le type d'équipement : four, chambre froide…";
    if (!typeId && typeName.trim() && !thermal) found.thermal_class = "Précisez s'il produit du chaud ou du froid.";
    for (const attribute of required)
      if (attributeValue(attribute, values[attribute.code]) === undefined)
        found[`attributes.${attribute.code}`] = `Renseignez : ${attribute.label.toLocaleLowerCase("fr")}.`;
    if (power.trim() && !(Number(power.trim().replace(",", ".")) > 0)) found.power_kw = "Indiquez un nombre, par exemple 7,5.";
    if (detailMissing && offline)
      found.type =
        "Les caractéristiques de ce type ne sont pas connues sur cet appareil. Reconnectez-vous, ou choisissez un type saisi librement.";
    return found;
  }

  function showErrors(found: Record<string, string>) {
    setErrors(found);
    if (found.power_kw) setMoreOpen(true);
    if (found.form) requestAnimationFrame(() => errorRef.current?.focus());
    else {
      const first = document.querySelector<HTMLElement>("[aria-invalid='true']");
      first?.focus();
    }
  }

  function reset() {
    key.current = null;
    setTypeName("");
    setTypeId(null);
    setThermal(null);
    setValues({});
    setQuantity(1);
    setName("");
    setBrandName("");
    setBrandId(null);
    setModel("");
    setSerial("");
    setPower("");
    setLocation("");
    setPhoto(null);
    plate.clear();
    setPlateBrand(null);
    setFromPlate({});
    setSuggested({});
    setDetails([]);
    readDetails.current = [];
    setStep("plate");
    setErrors({});
  }

  /**
   * Gardé sur l'appareil, envoyé au retour du réseau. Hors ligne, on reste sur le formulaire, remis à zéro
   * pour ajouter le suivant (une page jamais ouverte hors ligne ne s'afficherait pas) ; en ligne (service
   * indisponible), retour à la liste, où l'ajout apparaît « En attente d'envoi ».
   */
  async function queue(input: NewEquipmentInput, stay: boolean) {
    const label = quantity > 1 ? `${typeName.trim()} (${quantity})` : name.trim() || typeName.trim();
    const keep = async (file: File | null) => {
      if (!file || quantity > 1) return undefined;
      const fileId = crypto.randomUUID();
      await pendingFiles.put(fileId, file);
      return { fileId, name: file.name, type: file.type };
    };
    const files = { photo: await keep(photo), plate: await keep(plate.photo) };
    await enqueue<EquipmentCreateVariables>({
      kind: EQUIPMENT_CREATE_KIND,
      ownerId,
      variables: { ...input, ...files },
      fileIds: Object.values(files).flatMap((file) => (file ? [file.fileId] : [])),
      label,
    });
    toast({
      tone: "info",
      title: "Gardé sur cet appareil",
      description: "L'équipement sera ajouté dès le retour du réseau.",
    });
    if (stay) {
      reset();
      setQueued(label);
      requestAnimationFrame(() => queuedRef.current?.focus());
    } else router.push("/equipements");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sending || blocked || preparing) return;
    const found = validate();
    if (Object.keys(found).length > 0) return showErrors(found);
    key.current ??= crypto.randomUUID();
    const input: NewEquipmentInput = {
      establishmentId: establishment.id,
      libraryId,
      quantity,
      fields: fields(),
      key: key.current,
    };
    if (offline || !navigator.onLine) return void queue(input, true);

    startSending(async () => {
      const result = await createEquipment(input);
      if (result.ok) {
        for (const [file, kind, suffix] of [[plate.photo, "SERIAL_PLATE", "plate"], [photo, "PHOTO", "photo"]] as const) {
          if (!file || quantity > 1) continue;
          const data = new FormData();
          data.set("file", file, file.name);
          data.set("kind", kind);
          const added = await addEquipmentDocument(result.ids[0], data, `${input.key}:${suffix}`);
          // Service indisponible : la file reprend l'ajout avec la même clé (sans doublon), puis joint les photos
          if (!added.ok && added.kind === "unavailable") return void queue(input, false);
          if (!added.ok)
            toast({ tone: "info", title: "Équipement ajouté sans sa photo", description: `${added.message} Ajoutez-la depuis sa fiche.` });
        }
        await client.invalidateQueries({ queryKey: [EQUIPMENT_KEY] });
        router.push(
          quantity > 1
            ? `/equipements?bibliotheque=${encodeURIComponent(result.libraryId)}&ajoutes=${result.ids.length}`
            : "/equipements?ajoutes=1",
        );
        return;
      }
      if (result.kind === "unavailable") return void queue(input, false);
      if (result.kind === "session") {
        showErrors({ form: result.message });
        return;
      }
      const mapped: Record<string, string> = {};
      for (const [field, message] of Object.entries(result.fields ?? {})) mapped[formField(field)] = message;
      if (Object.keys(mapped).length === 0) mapped[formField(result.field)] = result.message;
      if (Object.keys(mapped).some((field) => field.startsWith("attributes.") && optional.some((a) => field === `attributes.${a.code}`)))
        setMoreOpen(true);
      if (["name", "brand", "model", "serial_number", "power_kw", "location_in_establishment"].some((field) => mapped[field]))
        setMoreOpen(true);
      // Un champ inconnu du formulaire : message général.
      const known = new Set(["type", "thermal_class", "brand", "name", "model", "serial_number", "power_kw", "location_in_establishment"]);
      for (const field of Object.keys(mapped))
        if (!known.has(field) && !field.startsWith("attributes.") && field !== "form") {
          mapped.form = mapped[field];
          delete mapped[field];
        }
      showErrors(mapped);
    });
  }

  function attributeField(attribute: TypeAttribute) {
    const field = `attributes.${attribute.code}`;
    const label = attribute.unit ? `${attribute.label} (${attribute.unit})` : attribute.label;
    const value = values[attribute.code];
    const set = (next: string | boolean) => {
      clear(field);
      setValues((current) => ({ ...current, [attribute.code]: next }));
    };
    if (attribute.value_type === "BOOLEAN")
      return (
        <Checkbox
          key={attribute.code}
          isSelected={value === true}
          onChange={(selected) => set(selected)}
          errorMessage={errors[field]}
        >
          {label}
        </Checkbox>
      );
    if (attribute.value_type === "ENUM")
      return (
        <div key={attribute.code} className="flex flex-col gap-1.5">
          <label htmlFor={`attr-${attribute.code}`} className="text-sm font-medium">
            {label}
            {attribute.is_required ? null : <span className="font-normal text-muted-foreground"> (facultatif)</span>}
          </label>
          <select
            id={`attr-${attribute.code}`}
            value={typeof value === "string" ? value : ""}
            onChange={(event) => set(event.target.value)}
            aria-invalid={errors[field] ? true : undefined}
            aria-describedby={errors[field] ? `attr-${attribute.code}-error` : undefined}
            className={inputClass}
          >
            <option value="">Choisir</option>
            {(attribute.allowed_values ?? []).map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
          {errors[field] ? (
            <p id={`attr-${attribute.code}-error`} className="text-sm text-destructive">
              {errors[field]}
            </p>
          ) : null}
        </div>
      );
    return (
      <TextField
        key={attribute.code}
        label={label}
        optional={!attribute.is_required}
        value={typeof value === "string" ? value : ""}
        onChange={set}
        inputMode={attribute.value_type === "NUMBER" ? "decimal" : undefined}
        errorMessage={errors[field]}
      />
    );
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-10">
      {queued ? (
        <p
          ref={queuedRef}
          tabIndex={-1}
          role="status"
          className="flex items-start gap-2 border-b border-border pb-3 outline-none"
        >
          <CloudUpload aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-muted-foreground" />
          <span>
            <span className="block font-medium">En attente d&apos;envoi : {queued}</span>
            <span className="block text-sm text-muted-foreground">
              Gardé sur cet appareil, il sera ajouté au retour du réseau. Vous pouvez ajouter le suivant.
            </span>
          </span>
        </p>
      ) : null}
      {errors.form ? (
        <p ref={errorRef} tabIndex={-1} role="alert" className="rounded-md border border-destructive px-4 py-3 text-destructive outline-none">
          {errors.form}
        </p>
      ) : null}

      {step === "plate" ? (
        <Section title="La plaque signalétique">
          <p className="-mt-2 max-w-prose text-muted-foreground">
            Photographiez-la : la marque, le modèle et le numéro de série se remplissent pendant que vous continuez.
            La plaque est souvent à l&apos;arrière de l&apos;appareil ou dans la porte.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <PlateButton label="Photographier la plaque" variant="default" onFile={scanPlate} />
            <Button type="button" variant="outline" size="touch" className="w-full sm:w-auto" onPress={openForm}>
              Continuer sans plaque
            </Button>
          </div>
        </Section>
      ) : (
        <>
      <div ref={formTop} tabIndex={-1} className="outline-none empty:hidden">
        <PlateStatus plate={plate} onRetake={scanPlate} />
      </div>
      <fieldset disabled={sending} className="contents">
        {severalEstablishments || here.length > 1 || needsLibrary ? (
          <Section title="Où se trouve-t-il ?">
            {severalEstablishments ? (
              <p>
                <span className="font-medium">{establishment.name}</span>
                <span className="block text-sm text-muted-foreground">
                  Pour l&apos;ajouter ailleurs, changez d&apos;établissement depuis votre profil.
                </span>
              </p>
            ) : null}
            {here.length > 1 ? (
              <>
                <p className="text-sm font-medium" id="library-label">
                  Bibliothèque
                </p>
                <ul aria-labelledby="library-label" className="flex flex-col gap-2">
                  {here.map((library) => (
                    <ChoiceRow
                      key={library.id}
                      name="library"
                      checked={library.id === libraryId}
                      onChange={() => setChosenLibrary(library.id)}
                    >
                      {library.name}
                    </ChoiceRow>
                  ))}
                </ul>
              </>
            ) : null}
            {needsLibrary ? (
              <p className={cn("text-sm", blocked ? "text-destructive" : "text-muted-foreground")}>
                {blocked
                  ? "Cet établissement n'a pas encore de bibliothèque, et votre rôle ne permet pas d'en créer une. Demandez à un responsable de la créer."
                  : "Il sera rangé dans une nouvelle bibliothèque « Cuisine », que vous pourrez renommer."}
              </p>
            ) : null}
          </Section>
        ) : null}

        <Section title="Quel équipement ?">
          <TextField
            label="Type"
            placeholder="Four mixte, chambre froide, lave-vaisselle…"
            value={typeName}
            onChange={(value) => {
              clear("type");
              edited("type");
              setTypeName(value);
              const exact = catalog.find(
                (type) => type.name.toLocaleLowerCase("fr") === value.trim().toLocaleLowerCase("fr"),
              );
              if (exact) {
                setTypeId(exact.id);
                setThermal(exact.thermalClass);
              } else if (typeId) {
                setTypeId(null);
                setValues({});
              }
            }}
            description={fromPlate.type ? PLATE_HINT : typeId ? "Type du catalogue." : undefined}
            errorMessage={errors.type}
            autoComplete="off"
          />
          <PlateSuggestion label="Type" value={suggested.type} onUse={(value) => applyPlateValue("type", value)} />
          {suggestions.length > 0 ? (
            <div className="flex flex-wrap gap-2" role="group" aria-label="Types du catalogue">
              {suggestions.map((type) => (
                <Button
                  key={type.id}
                  type="button"
                  variant="outline"
                  size="lg"
                  className="min-h-11"
                  onPress={() => chooseType(type)}
                >
                  {type.name}
                </Button>
              ))}
            </div>
          ) : null}

          {typeName.trim() && !typeId ? (
            <div className="flex flex-col gap-2">
              <p className="text-sm text-muted-foreground">
                Type absent du catalogue : il est gardé tel que saisi. Précisez s&apos;il produit du chaud ou
                du froid.
              </p>
              <div
                role="radiogroup"
                aria-label="Chaud ou froid"
                aria-invalid={errors.thermal_class ? true : undefined}
                aria-describedby={errors.thermal_class ? "thermal-error" : undefined}
                className="grid grid-cols-2 gap-2"
              >
                {(
                  [
                    ["HOT", "Chaud", "four, friteuse…"],
                    ["COLD", "Froid", "frigo, glaçons…"],
                  ] as const
                ).map(([value, label, hint]) => (
                  <label
                    key={value}
                    className={choiceCardClass(thermal === value)}
                  >
                    <input
                      type="radio"
                      name="thermal_class"
                      checked={thermal === value}
                      onChange={() => {
                        clear("thermal_class");
                        setThermal(value);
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
              {errors.thermal_class ? (
                <p id="thermal-error" className="text-sm text-destructive">
                  {errors.thermal_class}
                </p>
              ) : null}
            </div>
          ) : null}

          {typeId && detail.isPending && !offline ? (
            <div aria-hidden="true" className="h-12 animate-pulse rounded-md bg-muted" />
          ) : null}
          {required.length > 0 ? <div className="flex flex-col gap-4">{required.map(attributeField)}</div> : null}
        </Section>

        <Section title="Combien ?">
          <div className="flex items-center gap-3" role="group" aria-labelledby="quantity-label">
            <span id="quantity-label" className="sr-only">
              Quantité
            </span>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              className="size-12"
              aria-label="Un de moins"
              isDisabled={quantity <= 1}
              onPress={() => setQuantity((value) => Math.max(1, value - 1))}
            >
              <Minus aria-hidden="true" />
            </Button>
            <output aria-live="polite" className="min-w-12 text-center text-xl font-semibold">
              {quantity}
            </output>
            <Button
              type="button"
              variant="outline"
              size="icon-lg"
              className="size-12"
              aria-label="Un de plus"
              isDisabled={quantity >= MAX_QUANTITY}
              onPress={() => setQuantity((value) => Math.min(MAX_QUANTITY, value + 1))}
            >
              <Plus aria-hidden="true" />
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            {quantity > 1
              ? `${quantity} appareils identiques, une fiche chacun. Les numéros de série se complètent ensuite sur chaque fiche.`
              : `Plusieurs appareils identiques ? Ajoutez-les en une fois (jusqu'à ${MAX_QUANTITY}).`}
          </p>
        </Section>

        <Section title="Photo">
          <p className="-mt-2 text-sm text-muted-foreground">
            {quantity > 1
              ? "Une fiche par appareil : ajoutez les photos ensuite, sur chaque fiche."
              : "Facultatif : l'appareil et l'endroit où il se trouve."}
          </p>
          {quantity === 1 && photo ? (
            <div className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-border bg-card py-1 pr-1 pl-4">
              <span className="flex min-w-0 items-center gap-2 text-sm">
                <ImageIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                <span className="truncate">{photo.name}</span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-lg"
                className="size-11 shrink-0"
                aria-label={`Retirer ${photo.name}`}
                isDisabled={sending}
                onPress={() => {
                  setPhoto(null);
                  requestAnimationFrame(() => photoButton.current?.focus());
                }}
              >
                <X aria-hidden="true" />
              </Button>
            </div>
          ) : null}
          {quantity === 1 && !photo ? (
            <MediaPicker onFiles={([file]) => void choosePhoto(file)}>
              {(open) => (
                <Button
                  ref={photoButton}
                  type="button"
                  variant="outline"
                  size="touch"
                  className="self-start border-foreground/40"
                  isPending={preparing}
                  aria-describedby={errors.photo ? "equipment-photo-error" : undefined}
                  onPress={open}
                >
                  {preparing ? null : <Camera aria-hidden="true" className="size-4" />}
                  {preparing ? "Préparation…" : "Ajouter une photo"}
                </Button>
              )}
            </MediaPicker>
          ) : null}
          {errors.photo ? (
            <p id="equipment-photo-error" role="alert" className="text-sm text-destructive">
              {errors.photo}
            </p>
          ) : null}
        </Section>

        <section className="flex flex-col gap-4">
          <button
            type="button"
            aria-expanded={moreOpen}
            aria-controls="more-details"
            onClick={() => setMoreOpen((open) => !open)}
            className="flex min-h-11 items-center justify-between gap-3 border-y border-border py-3 text-left font-heading text-xl font-semibold focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <span>
              Plus de détails
              <span className="block font-sans text-sm font-normal text-muted-foreground">
                Marque, modèle{quantity === 1 ? ", n° de série" : ""}, puissance, emplacement : facultatif
              </span>
            </span>
            <ChevronDown aria-hidden="true" className={cn("size-5 shrink-0 transition-transform", moreOpen && "rotate-180")} />
          </button>
          <div id="more-details" hidden={!moreOpen} className="flex flex-col gap-4">
            <TextField
              label="Marque"
              optional
              value={brandName}
              onChange={(value) => {
                clear("brand");
                edited("brand");
                setBrandName(value);
                setBrandId(null);
              }}
              description={fromPlate.brand ? PLATE_HINT : brandId ? "Marque de la liste." : undefined}
              errorMessage={errors.brand}
              autoComplete="off"
            />
            <PlateSuggestion label="Marque" value={suggested.brand} onUse={(value) => applyPlateValue("brand", value)} />
            {brandSuggestions.length > 0 && brandId === null ? (
              <div className="flex flex-wrap gap-2" role="group" aria-label="Marques proposées">
                {brandSuggestions.map((brand) => (
                  <Button
                    key={brand.id}
                    type="button"
                    variant="outline"
                    size="lg"
                    className="min-h-11"
                    onPress={() => {
                      clear("brand");
                      edited("brand");
                      setBrandName(brand.name);
                      setBrandId(brand.id);
                    }}
                  >
                    {brand.name}
                  </Button>
                ))}
              </div>
            ) : null}
            <TextField
              label="Modèle"
              optional
              value={model}
              onChange={(value) => { clear("model"); edited("model"); setModel(value); }}
              description={fromPlate.model ? PLATE_HINT : undefined}
              errorMessage={errors.model}
            />
            <PlateSuggestion label="Modèle" value={suggested.model} onUse={(value) => applyPlateValue("model", value)} />
            {quantity === 1 ? (
              <>
                <TextField
                  label="Numéro de série"
                  optional
                  value={serial}
                  onChange={(value) => { clear("serial_number"); edited("serial"); setSerial(value); }}
                  description={fromPlate.serial ? PLATE_HINT : "Sur la plaque signalétique, souvent à l'arrière ou dans la porte."}
                  errorMessage={errors.serial_number}
                />
                <PlateSuggestion label="Numéro de série" value={suggested.serial} onUse={(value) => applyPlateValue("serial", value)} />
              </>
            ) : null}
            <TextField
              label="Puissance (kW)"
              optional
              inputMode="decimal"
              value={power}
              onChange={(value) => { clear("power_kw"); edited("power"); setPower(value); }}
              description={fromPlate.power ? PLATE_HINT : undefined}
              errorMessage={errors.power_kw}
            />
            <PlateSuggestion label="Puissance" value={suggested.power} onUse={(value) => applyPlateValue("power", value)} />
            <TextField
              label="Emplacement"
              optional
              placeholder="Cuisine du fond, réserve…"
              value={location}
              onChange={(value) => { clear("location_in_establishment"); setLocation(value); }}
              errorMessage={errors.location_in_establishment}
            />
            <TextField
              label="Nom"
              optional
              placeholder="Four du passe"
              value={name}
              onChange={(value) => { clear("name"); setName(value); }}
              errorMessage={errors.name}
            />
            {optional.length > 0 ? optional.map(attributeField) : null}
            <PlateDetails details={details} onChange={setDetails} />
          </div>
        </section>
      </fieldset>

      <div className="flex flex-col gap-3 sm:flex-row-reverse sm:justify-start">
        <Button type="submit" size="touch" isDisabled={sending || blocked || preparing} className="w-full sm:w-auto" isPending={sending}>
          {sending ? "Ajout en cours" : quantity > 1 ? `Ajouter (${quantity})` : "Ajouter"}
        </Button>
        <Button type="button" variant="outline" size="touch" className="w-full sm:w-auto" onPress={() => router.push("/equipements")}>
          Annuler
        </Button>
      </div>
        </>
      )}
    </form>
  );
}
