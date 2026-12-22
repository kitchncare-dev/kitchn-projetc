// Compression des photos dans le navigateur, avant l'envoi (décision du propriétaire, 2026-12-21) : WebP qualité
// 0,9, plus grand côté ramené à 3000 px. Le technicien zoome sur les photos pour aider à distance : on garde le
// maximum de netteté, la différence avec l'original est invisible, et une photo de téléphone de 4 à 8 Mo tombe vers
// 1 à 2 Mo (envoi bien plus rapide sur le réseau d'une cuisine).
//
// Garde-fous :
// - on n'agrandit jamais une image, et une image déjà petite et légère est envoyée telle quelle ;
// - Safari ne sait pas toujours produire du WebP (le canevas rend alors un PNG, plus lourd que l'original) : le type
//   produit est vérifié, et l'image est alors encodée en JPEG qualité 0,9 ;
// - si la photo ne peut pas être décodée (HEIC hors de Safari…) ou si le résultat n'est pas plus léger, l'original
//   part tel quel : l'API l'accepte (type et taille vérifiés par elle) ; un HEIC décodé est toujours converti, même
//   plus lourd, pour s'afficher ailleurs que dans Safari ;
// - l'orientation donnée par l'appareil photo (EXIF) est appliquée au décodage, la photo n'arrive pas couchée ;
//   les autres métadonnées (position GPS comprise) ne sont pas recopiées.
// Les documents (PDF) ne passent pas par ici.

export const PHOTO_MAX_SIDE = 3000;
export const PHOTO_QUALITY = 0.9;
/** En dessous, une image qui n'a pas besoin d'être réduite est gardée telle quelle. */
const SMALL_ENOUGH_BYTES = 1_000_000;

const COMPRESSIBLE = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"]);

function canvasBlob(canvas: HTMLCanvasElement, type: string): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, PHOTO_QUALITY));
}

function renamed(name: string, type: string): string {
  const extension = type === "image/webp" ? "webp" : "jpg";
  const base = name.replace(/\.[^./\\]+$/, "") || "photo";
  return `${base}.${extension}`;
}

/** Dimensions cibles : plus grand côté à 3000 px au plus, jamais agrandi. */
export function targetSize(width: number, height: number, maxSide = PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Photo prête à l'envoi : compressée si c'est utile, sinon le fichier d'origine. Ne rejette jamais. */
export async function compressPhoto(file: File): Promise<File> {
  if (typeof document === "undefined" || !COMPRESSIBLE.has(file.type.toLowerCase())) return file;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return file;
  }
  try {
    const size = targetSize(bitmap.width, bitmap.height);
    const reduced = size.width < bitmap.width;
    const isHeic = file.type === "image/heic" || file.type === "image/heif";
    if (!reduced && file.size <= SMALL_ENOUGH_BYTES && !isHeic) {
      return file;
    }
    const canvas = document.createElement("canvas");
    canvas.width = size.width;
    canvas.height = size.height;
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    let blob = await canvasBlob(canvas, "image/webp");
    if (!blob || blob.type !== "image/webp") blob = await canvasBlob(canvas, "image/jpeg");
    // Libère la mémoire du canevas tout de suite (iOS limite fortement la mémoire des canevas)
    canvas.width = 0;
    canvas.height = 0;
    if (!blob || (blob.type !== "image/webp" && blob.type !== "image/jpeg")) return file;
    // HEIC : converti même s'il grossit, sinon il ne s'affiche que dans Safari
    if (blob.size >= file.size && !isHeic) return file;
    return new File([blob], renamed(file.name, blob.type), { type: blob.type, lastModified: file.lastModified });
  } catch {
    return file;
  } finally {
    bitmap.close();
  }
}
