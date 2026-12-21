import { execFile } from 'node:child_process';
import { open } from 'node:fs/promises';
import { VIDEO_MAX_DURATION_S } from './video-config.js';

/**
 * Conversion d'une vidéo envoyée depuis un téléphone (ADR 0026) : MP4 H.264 lisible partout, à la meilleure qualité
 * raisonnable, dans 1920×1080 (ou 1080×1920), sans métadonnées, plus une image d'aperçu JPEG.
 * ffmpeg et ffprobe sont lancés sans shell (arguments séparés) ; la source n'est pas fiable : signature vérifiée,
 * démultiplexeur imposé, aucun protocole autre que le fichier local.
 */

/** Source refusée pour de bon (illisible, pas de piste vidéo…) : inutile de réessayer. */
export class InvalidVideoError extends Error {}

export type VideoContainer = 'mov' | 'matroska';

/** Conteneur d'après la signature : ISO BMFF (MP4, MOV, 3GP) ou EBML (WebM, Matroska). */
export function detectVideoContainer(head: Buffer): VideoContainer | null {
  if (head.length >= 12 && head.subarray(4, 8).toString('latin1') === 'ftyp')
    return 'mov';
  if (
    head.length >= 4 &&
    head.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
  )
    return 'matroska';
  return null;
}

export async function readHead(path: string, bytes = 64): Promise<Buffer> {
  const handle = await open(path, 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

export interface ProbedVideo {
  durationS: number;
  width: number;
  height: number;
  hdr: boolean;
  hasAudio: boolean;
}

/** Fonctions de transfert HDR (HLG des iPhone, PQ) : converties en SDR, sinon les couleurs seraient délavées. */
const HDR_TRANSFERS = new Set(['arib-std-b67', 'smpte2084']);

/** Lance un programme sans shell ; échec : message court (dernières lignes de l'erreur), jamais le fichier. */
export function run(
  command: string,
  args: string[],
  timeoutMs: number,
): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { timeout: timeoutMs, maxBuffer: 8 * 1024 * 1024, killSignal: 'SIGKILL' },
      (error, stdout, stderr) => {
        if (!error) return resolve(stdout);
        const tail = stderr.trim().split('\n').slice(-3).join(' | ');
        const { killed, code } = error as Error & {
          killed?: boolean;
          code?: number | string;
        };
        // Sortie en erreur du programme : le fichier est en cause. Programme absent, fin forcée (délai, mémoire),
        // signal : erreur passagère du job, la vidéo sera reprise.
        const invalid = typeof code === 'number' && !killed;
        const message =
          `${command} ${invalid ? 'en échec' : 'interrompu'} : ${tail || error.message}`.slice(
            0,
            300,
          );
        reject(invalid ? new InvalidVideoError(message) : new Error(message));
      },
    );
  });
}

/** Options d'entrée communes à ffprobe et ffmpeg : démultiplexeur imposé, fichier local seulement. */
function inputArgs(path: string, container: VideoContainer): string[] {
  return ['-protocol_whitelist', 'file', '-f', container, '-i', path];
}

interface FfprobeOutput {
  streams?: {
    codec_type?: string;
    width?: number;
    height?: number;
    color_transfer?: string;
  }[];
  format?: { duration?: string };
}

export async function probe(
  path: string,
  container: VideoContainer,
  ffprobe = 'ffprobe',
): Promise<ProbedVideo> {
  const output = await run(
    ffprobe,
    [
      '-v',
      'error',
      ...inputArgs(path, container).slice(0, 4),
      '-show_entries',
      'stream=codec_type,width,height,color_transfer:format=duration',
      '-of',
      'json',
      path,
    ],
    60_000,
  );
  let parsed: FfprobeOutput;
  try {
    parsed = JSON.parse(output) as FfprobeOutput;
  } catch {
    throw new InvalidVideoError('Analyse de la vidéo illisible');
  }
  const video = parsed.streams?.find((stream) => stream.codec_type === 'video');
  if (!video?.width || !video.height)
    throw new InvalidVideoError('Aucune piste vidéo lisible');
  return {
    durationS: Number(parsed.format?.duration ?? 0),
    width: video.width,
    height: video.height,
    hdr: HDR_TRANSFERS.has(video.color_transfer ?? ''),
    hasAudio: Boolean(
      parsed.streams?.some((stream) => stream.codec_type === 'audio'),
    ),
  };
}

/** Cadre de sortie : 1920×1080 en paysage, 1080×1920 en portrait, jamais agrandi, dimensions paires. */
const FIT_1080P =
  "scale=w='min(iw,if(gte(iw,ih),1920,1080))':h='min(ih,if(gte(iw,ih),1080,1920))'" +
  ':force_original_aspect_ratio=decrease:force_divisible_by=2';

/** HDR (HLG ou PQ) vers SDR BT.709 : linéarisation, mappage des tons (Hable), retour en BT.709. */
const HDR_TO_SDR =
  'zscale=t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,tonemap=tonemap=hable:desat=0,' +
  'zscale=t=bt709:m=bt709:r=tv,format=yuv420p';

/** Arguments de conversion : H.264 High CRF 18 (préréglage slow), débit plafonné, AAC, démarrage rapide. */
export function transcodeArgs(
  input: string,
  container: VideoContainer,
  source: ProbedVideo,
  output: string,
): string[] {
  const filters = [...(source.hdr ? [HDR_TO_SDR] : []), FIT_1080P];
  return [
    '-hide_banner',
    '-nostdin',
    '-v',
    'error',
    ...inputArgs(input, container),
    '-map',
    '0:v:0',
    '-map',
    '0:a:0?',
    '-t',
    String(VIDEO_MAX_DURATION_S),
    '-vf',
    filters.join(','),
    '-fpsmax',
    '60',
    '-c:v',
    'libx264',
    '-preset',
    'slow',
    '-crf',
    '18',
    '-maxrate',
    '16M',
    '-bufsize',
    '32M',
    '-profile:v',
    'high',
    '-pix_fmt',
    'yuv420p',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-colorspace',
    'bt709',
    '-c:a',
    'aac',
    '-b:a',
    '160k',
    '-ac',
    '2',
    // Ni position GPS, ni appareil, ni chapitres, ni sous-titres
    '-map_metadata',
    '-1',
    '-map_chapters',
    '-1',
    '-sn',
    '-dn',
    '-movflags',
    '+faststart',
    '-f',
    'mp4',
    '-y',
    output,
  ];
}

/** Image d'aperçu : une image à 1 s (ou au milieu d'une vidéo plus courte), côté le plus long 1280 px. */
export function posterArgs(
  video: string,
  durationS: number,
  output: string,
): string[] {
  const at = Math.max(0, Math.min(1, durationS / 2));
  return [
    '-hide_banner',
    '-nostdin',
    '-v',
    'error',
    '-ss',
    at.toFixed(2),
    '-protocol_whitelist',
    'file',
    '-f',
    'mp4',
    '-i',
    video,
    '-frames:v',
    '1',
    '-vf',
    "scale=w='min(iw,1280)':h='min(ih,1280)':force_original_aspect_ratio=decrease",
    '-q:v',
    '3',
    '-f',
    'image2',
    '-y',
    output,
  ];
}
