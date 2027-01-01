"use client";

import { useEffect, useRef, useState } from "react";

import { ActionNotes } from "@/components/customer/action-notes";
import { PLATE_HINT, PlateButton, PlateDetails, PlateStatus, PlateSuggestion } from "@/components/customer/plate-scan";
import { Button } from "@/components/ui/button";
import { TextField } from "@/components/ui/field";
import { addEquipmentDocument, updateEquipment } from "@/lib/customer/equipment-detail-actions";
import type { EquipmentEditInput } from "@/lib/customer/equipment-detail";
import { useOnlineAction } from "@/lib/customer/use-online-action";
import { mergeDetails, mergePlate, type PlateDetail, type PlateField, type PlateValues } from "@/lib/plate/plate-merge";
import type { PlateRead } from "@/lib/plate/read-plate";
import { usePlateScan } from "@/lib/plate/use-plate-scan";

// « Modifier » (R12) : nom, marque, modèle, n° de série, puissance, emplacement, description, informations de la plaque. Enregistré en ligne avec
// la version lue ; une fiche changée entre-temps est relue et la modification est à refaire (message de l'API).
// « Scanner la plaque » (F32, ADR 0030) ouvre le même formulaire : champs vides remplis, autres valeurs proposées, rien
// d'enregistré sans « Enregistrer » ; la photo est alors jointe aux documents.

const FORM_FIELD = { brand: "brand", model: "model", serial: "serial_number", power: "power_kw" } as const;
type FormPlateField = keyof typeof FORM_FIELD;
type TextKey = Exclude<keyof EquipmentEditInput, "brand_id" | "plate_details">;
const isFormField = (field: PlateField): field is FormPlateField => field !== "type";

export function EditEquipment({ equipmentId, version, initial }: { equipmentId: string; version: number; initial: EquipmentEditInput }) {
  const { run, pending, offline, message, fields, busy } = useOnlineAction();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [powerError, setPowerError] = useState<string>();
  const plate = usePlateScan();
  const [fromPlate, setFromPlate] = useState<PlateValues>({});
  const [suggested, setSuggested] = useState<PlateValues>({});
  const [plateBrand, setPlateBrand] = useState<{ id: string; name: string } | null>(null);
  const readDetails = useRef<PlateDetail[]>([]);
  const typed = useRef(values);
  const documentKey = useRef<string | null>(null);

  useEffect(() => {
    typed.current = values;
  }, [values]);

  function change(key: TextKey, value: string) {
    setValues((current) => ({ ...current, [key]: value, ...(key === "brand" ? { brand_id: null } : {}) }));
    if (key === "power_kw") setPowerError(undefined);
    const field = (Object.keys(FORM_FIELD) as FormPlateField[]).find((name) => FORM_FIELD[name] === key);
    if (!field) return;
    setFromPlate((current) => ({ ...current, [field]: undefined }));
    setSuggested((current) => ({ ...current, [field]: undefined }));
  }

  function applyPlateValue(field: FormPlateField, value: string, brand = plateBrand) {
    change(FORM_FIELD[field], value);
    if (field === "brand" && brand?.name === value) setValues((current) => ({ ...current, brand_id: brand.id }));
    setFromPlate((current) => ({ ...current, [field]: value }));
  }

  function onPlateRead({ values: read, details = [], brandId }: PlateRead) {
    const brand = brandId && read.brand ? { id: brandId, name: read.brand } : null;
    if (brand) setPlateBrand(brand);
    const { brand: name, model, serial_number, power_kw } = typed.current;
    const { fill, suggest } = mergePlate({ brand: name, model, serial: serial_number, power: power_kw }, { ...read, type: undefined });
    for (const [field, value] of Object.entries(fill)) if (isFormField(field as PlateField)) applyPlateValue(field as FormPlateField, value, brand);
    setSuggested((current) => ({ ...current, ...suggest }));
    if (details.length === 0) return;
    const previous = readDetails.current;
    readDetails.current = details;
    setValues((current) => ({ ...current, plate_details: mergeDetails(current.plate_details, details, previous) }));
  }

  function start() {
    setValues(initial);
    setFromPlate({});
    setSuggested({});
    setPowerError(undefined);
    readDetails.current = [];
    setOpen(true);
  }

  function scan(file: File) {
    if (!open) {
      typed.current = initial;
      start();
    }
    documentKey.current = crypto.randomUUID();
    plate.scan(file, onPlateRead);
  }

  function close() {
    plate.clear();
    setOpen(false);
  }

  function save() {
    if (values.power_kw.trim() && !(Number(values.power_kw.trim().replace(",", ".")) > 0))
      return setPowerError("Indiquez un nombre, par exemple 7,5.");
    // Seuls les champs changés partent : une marque retirée du catalogue depuis ne bloque pas le reste
    const changed = Object.fromEntries(
      Object.entries(values).filter(([key, value]) => value !== initial[key as keyof EquipmentEditInput]),
    ) as Partial<EquipmentEditInput>;
    // Nom et identifiant de la marque vont ensemble
    if ("brand" in changed || "brand_id" in changed) Object.assign(changed, { brand: values.brand, brand_id: values.brand_id });
    const photo = plate.photo;
    run(
      async () => {
        // La photo d'abord : la fiche change de version à l'enregistrement, un nouvel essai serait refusé
        if (photo && documentKey.current) {
          const data = new FormData();
          data.set("file", photo, photo.name);
          data.set("kind", "SERIAL_PLATE");
          const added = await addEquipmentDocument(equipmentId, data, documentKey.current);
          if (!added.ok) return added;
        }
        return Object.keys(changed).length > 0 ? updateEquipment(equipmentId, changed, version) : { ok: true };
      },
      photo ? "Fiche enregistrée, plaque jointe" : "Fiche enregistrée",
      close,
    );
  }

  const field = (key: TextKey) => ({
    value: values[key],
    onChange: (value: string) => change(key, value),
    errorMessage: fields[key],
  });
  const plateField = (name: FormPlateField) => ({
    ...field(FORM_FIELD[name]),
    description: fromPlate[name] ? PLATE_HINT : undefined,
  });
  const suggestion = (name: FormPlateField, label: string) => (
    <PlateSuggestion label={label} value={suggested[name]} onUse={(value) => applyPlateValue(name, value)} />
  );

  if (!open)
    return (
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button variant="outline" size="touch" className="w-full sm:w-auto" onPress={start}>
          Modifier
        </Button>
        <PlateButton label="Scanner la plaque" onFile={scan} />
      </div>
    );
  return (
    <form
      className="flex flex-col gap-4 border-y border-border py-4"
      onSubmit={(event) => {
        event.preventDefault();
        save();
      }}
    >
      {plate.status === "idle" ? (
        <PlateButton label="Scanner la plaque" onFile={scan} />
      ) : (
        <PlateStatus plate={plate} onRetake={scan} />
      )}
      <TextField label="Nom" optional maxLength={120} {...field("name")} />
      <TextField label="Marque" optional maxLength={100} {...plateField("brand")} />
      {suggestion("brand", "Marque")}
      <TextField label="Modèle" optional maxLength={100} {...plateField("model")} />
      {suggestion("model", "Modèle")}
      <TextField label="N° de série" optional maxLength={100} {...plateField("serial")} />
      {suggestion("serial", "N° de série")}
      <TextField label="Puissance (kW)" optional inputMode="decimal" {...plateField("power")} errorMessage={powerError ?? fields.power_kw} />
      {suggestion("power", "Puissance")}
      <TextField label="Emplacement" optional maxLength={120} {...field("location_in_establishment")} />
      <TextField label="Description" optional multiline maxLength={2000} inputClassName="min-h-24" {...field("description")} />
      <PlateDetails details={values.plate_details} onChange={(plate_details) => setValues((current) => ({ ...current, plate_details }))} />
      <ActionNotes offline={offline} what="enregistrer" message={message} />
      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="submit" size="touch" isDisabled={busy} isPending={pending}>
          {pending ? "Enregistrement…" : "Enregistrer"}
        </Button>
        <Button variant="outline" size="touch" isDisabled={pending} onPress={close}>
          Annuler
        </Button>
      </div>
    </form>
  );
}
