// Découpe d'une vidéo dans le navigateur, sans la réencoder : les images des premières secondes sont recopiées telles
// quelles. Le fichier d'origine est lu par morceaux, jamais chargé en entier.

import {
  ALL_FORMATS,
  BlobSource,
  BufferTarget,
  Conversion,
  Input,
  MkvOutputFormat,
  MovOutputFormat,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  WebMOutputFormat,
  type OutputFormat,
  type StreamTargetChunk,
  type Target,
} from "mediabunny";

/** Durée en secondes, lue dans le fichier : marche aussi pour un format que le navigateur n'affiche pas (HEVC). */
export async function durationOf(file: File): Promise<number | null> {
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    return await input.computeDuration();
  } finally {
    input.dispose();
  }
}

/** Premières secondes de la vidéo ; `null` si l'image ou le son ne peut pas être recopié. */
export async function cutToFirstSeconds(file: File, seconds: number): Promise<File | null> {
  const { format, target, parts } = outputFor(file.type);
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });
  try {
    const output = new Output({ format, target });
    const conversion = await Conversion.init({ input, output, trim: { start: 0, end: seconds }, showWarnings: false });
    const lost = conversion.discardedTracks.some(({ track }) => track.type === "video" || track.type === "audio");
    if (!conversion.isValid || lost) return null;
    await conversion.execute();
    return new File(parts(), file.name, { type: file.type, lastModified: file.lastModified });
  } finally {
    input.dispose();
  }
}

function outputFor(type: string): { format: OutputFormat; target: Target; parts: () => BlobPart[] } {
  if (type === "video/webm" || type === "video/x-matroska") {
    const target = new BufferTarget();
    const format = type === "video/webm" ? new WebMOutputFormat() : new MkvOutputFormat();
    return { format, target, parts: () => (target.buffer ? [target.buffer] : []) };
  }
  // Vidéos de téléphone, jusqu'à plusieurs centaines de Mo : écrites dans l'ordre, chaque morceau confié au navigateur
  const parts: Blob[] = [];
  const target = new StreamTarget(
    new WritableStream<StreamTargetChunk>({
      write({ data }) {
        parts.push(new Blob([data]));
      },
    }),
    { chunked: true },
  );
  const options = { fastStart: "fragmented" } as const;
  const format = type === "video/quicktime" ? new MovOutputFormat(options) : new Mp4OutputFormat(options);
  return { format, target, parts: () => parts };
}
