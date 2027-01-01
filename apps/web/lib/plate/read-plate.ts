import { confirmWithCodes, isComplete, type PlateDetail, type PlateValues } from "./plate-merge";
import { parsePlateCode, type PlateCode } from "./plate-code";

// Lecture d'une photo de plaque (F32, ADR 0030) : le code d'abord, sur l'appareil ; la photo n'est envoyée que s'il
// manque la marque, le modèle ou le numéro de série.

/** Champs lus ; `brandId`, `typeId` : éléments du catalogue reconnus par l'API. */
export type PlateRead = { values: PlateValues; details?: PlateDetail[]; brandId?: string; typeId?: string };

type ApiReading = {
  brand_id: string | null;
  brand_name: string | null;
  equipment_type_id: string | null;
  equipment_type_name: string | null;
  model: string | null;
  serial_number: string | null;
  power_kw: number | null;
  /** Absentes tant que l'API n'est pas à jour. */
  plate_details?: PlateDetail[];
};

export class PlateReadError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = "PlateReadError";
  }
}

const CODE_TIMEOUT_MS = 15_000;
const READER = "/vendor/zxing/";

const READER_FILES = ["worker.js", "reader.js", "zxing_reader.wasm"];

/**
 * Charge d'avance le lecteur de codes (environ 1 Mo) : il reste ainsi disponible hors ligne (public/sw.js). À la
 * première visite, attend que le service worker ait pris la main : avant, rien ne serait gardé.
 */
export function warmCodeReader() {
  const load = () => {
    for (const file of READER_FILES) void fetch(READER + file).catch(() => {});
  };
  const workers = navigator.serviceWorker;
  if (!workers || workers.controller) return load();
  workers.addEventListener("controllerchange", load, { once: true });
  return () => workers.removeEventListener("controllerchange", load);
}

/** Textes des codes présents sur la photo ; liste vide si rien n'est lisible. Ne rejette jamais. */
function readCodes(image: Blob, signal: AbortSignal): Promise<string[]> {
  return new Promise((resolve) => {
    let worker: Worker;
    try {
      worker = new Worker(`${READER}worker.js`);
    } catch {
      return resolve([]);
    }
    const end = (texts: string[]) => {
      clearTimeout(timer);
      worker.terminate();
      resolve(texts);
    };
    const timer = setTimeout(() => end([]), CODE_TIMEOUT_MS);
    signal.addEventListener("abort", () => end([]), { once: true });
    worker.onmessage = ({ data }) => end(Array.isArray(data) ? data.map(String) : []);
    worker.onerror = () => end([]);
    worker.postMessage(image);
  });
}

function valuesOf(codes: PlateCode[]): PlateValues {
  const values: PlateValues = {};
  for (const code of codes) {
    values.brand ??= code.brand;
    values.model ??= code.model;
    values.serial ??= code.serial;
  }
  return values;
}

async function askApi(photo: File, signal: AbortSignal): Promise<ApiReading> {
  const body = new FormData();
  body.set("file", photo, photo.name);
  const response = await fetch("/bff/plaques", { method: "POST", body, signal, credentials: "same-origin" });
  if (!response.ok) {
    const error = (await response.json().catch(() => null)) as { code?: string } | null;
    throw new PlateReadError(error?.code ?? "plate_reading_failed");
  }
  return (await response.json()) as ApiReading;
}

/**
 * Lit la plaque et annonce les valeurs au fur et à mesure : celles du code, puis celles du texte. Une valeur donnée par
 * le code n'est pas relue sur l'image. `online` faux : le code seulement.
 */
export async function readPlate(
  photo: File,
  { online, signal, onRead }: { online: boolean; signal: AbortSignal; onRead: (read: PlateRead) => void },
): Promise<"read" | "empty" | "offline"> {
  const codes = (await readCodes(photo, signal)).map(parsePlateCode);
  signal.throwIfAborted();
  const fromCode = valuesOf(codes);
  const some = Object.values(fromCode).some(Boolean);
  if (some) onRead({ values: fromCode });
  if (isComplete(fromCode)) return "read";
  if (!online) return some ? "read" : "offline";

  const reading = await askApi(photo, signal);
  signal.throwIfAborted();
  const model = fromCode.model ? undefined : (reading.model ?? undefined);
  const serial = fromCode.serial ? undefined : (reading.serial_number ?? undefined);
  const values: PlateValues = {
    type: reading.equipment_type_name ?? undefined,
    brand: fromCode.brand ? undefined : (reading.brand_name ?? undefined),
    model: model && confirmWithCodes(model, codes),
    serial: serial && confirmWithCodes(serial, codes),
    power: reading.power_kw === null ? undefined : String(reading.power_kw).replace(".", ","),
  };
  const details = reading.plate_details ?? [];
  if (!Object.values(values).some(Boolean) && details.length === 0) return some ? "read" : "empty";
  onRead({
    values,
    details,
    brandId: fromCode.brand ? undefined : (reading.brand_id ?? undefined),
    typeId: reading.equipment_type_id ?? undefined,
  });
  return "read";
}
