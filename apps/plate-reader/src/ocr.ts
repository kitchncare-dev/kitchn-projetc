import { readFile } from 'node:fs/promises';
import { InferenceSession, Tensor } from 'onnxruntime-node';
import sharp, { type Sharp } from 'sharp';
import { blobs, rows, smallestBox, type Box } from './geometry.js';

/** Plus grand côté de l'image où l'on cherche les lignes ; chaque ligne est ensuite lue sur la photo entière. */
const SEARCH_SIDE = 1_280;
/** Réglages publiés avec le modèle (inference.yml de PP-OCRv6_small_det). */
const PIXEL_THRESHOLD = 0.2;
const BOX_THRESHOLD = 0.45;
const UNCLIP = 1.4;
const MEAN = [0.485, 0.456, 0.406] as const;
const DEVIATION = [0.229, 0.224, 0.225] as const;

/** Hauteur des lignes attendue par PP-OCRv6_small_rec. */
const LINE_HEIGHT = 48;
const MAX_LINE_WIDTH = 2_400;
const LINES_AT_ONCE = 6;
const MAX_LINES = 200;
/** En dessous, une ligne n'est pas sûre : elle est écartée plutôt que devinée. */
const LINE_CONFIDENCE = 0.6;
/** En dessous, en moyenne, la photo est sans doute à l'envers. */
const UPRIGHT_CONFIDENCE = 0.8;
const MAX_PIXELS = 50_000_000;

/** Photo décodée, trois octets par point (rouge, vert, bleu). */
interface Picture {
  data: Buffer;
  width: number;
  height: number;
}
interface Line {
  text: string;
  confidence: number;
  box: Box;
}

/** Caractères du modèle, dans l'ordre de ses sorties (`character_dict` de son inference.yml), puis l'espace. */
export function readCharacters(yaml: string): string[] {
  const list = yaml.split(/^ {2}character_dict:\n/mu)[1] ?? '';
  const characters = [...list.matchAll(/^ {2}- (.*)$/gmu)].map(([, value = '']) => {
    if (value.startsWith("'")) return value.slice(1, -1).replaceAll("''", "'");
    return value.startsWith('"') ? String(JSON.parse(value)) : value;
  });
  return [...characters, ' '];
}

/** Sortie du modèle de lecture : le caractère le plus probable à chaque pas, sans les répétitions ni les vides. */
export function decode(scores: Float32Array, steps: number, characters: string[]): { text: string; confidence: number } {
  const classes = scores.length / steps;
  let text = '';
  let sum = 0;
  let kept = 0;
  let previous = 0;
  for (let step = 0; step < steps; step++) {
    let best = 0;
    for (let c = 1; c < classes; c++)
      if ((scores[step * classes + c] ?? 0) > (scores[step * classes + best] ?? 0)) best = c;
    // 0 : aucun caractère
    if (best !== 0 && best !== previous) {
      text += characters[best - 1] ?? '';
      sum += scores[step * classes + best] ?? 0;
      kept++;
    }
    previous = best;
  }
  return { text: text.trim(), confidence: kept ? sum / kept : 0 };
}

/** PP-OCRv6 (ADR 0030) : un modèle trouve les lignes de texte, un autre les lit. Rien ne sort du processus. */
export class PlateOcr {
  private constructor(
    private readonly finder: InferenceSession,
    private readonly reader: InferenceSession,
    private readonly characters: string[],
  ) {}

  static async load(directory: string, threads: number): Promise<PlateOcr> {
    const options: InferenceSession.SessionOptions = { intraOpNumThreads: threads, graphOptimizationLevel: 'all' };
    const [finder, reader, yaml] = await Promise.all([
      InferenceSession.create(`${directory}/det.onnx`, options),
      InferenceSession.create(`${directory}/rec.onnx`, options),
      readFile(`${directory}/rec.yml`, 'utf8'),
    ]);
    return new PlateOcr(finder, reader, readCharacters(yaml));
  }

  /** Lignes de la plaque, de haut en bas ; deux espaces séparent les colonnes d'une même rangée. */
  async read(image: Buffer): Promise<string[]> {
    const upright = sharp(image, { limitInputPixels: MAX_PIXELS }).rotate();
    let lines = await this.lines(await picture(upright));
    const sideways = lines.filter(({ box }) => box.height > box.width * 1.5).length > lines.length / 2;
    if (lines.length && (sideways || confidence(lines) < UPRIGHT_CONFIDENCE)) {
      // Plaque posée de côté ou à l'envers : le sens le mieux lu l'emporte
      const source = await upright.clone().png({ compressionLevel: 1 }).toBuffer();
      for (const angle of sideways ? [90, 270] : [180]) {
        const turned = await this.lines(await picture(sharp(source).rotate(angle)));
        if (turned.length && confidence(turned) > confidence(lines)) lines = turned;
      }
    }
    const sure = lines.filter((line) => line.text && line.confidence >= LINE_CONFIDENCE);
    return rows(sure)
      .map((row) => row.map(({ text }) => text).join('  ').slice(0, 300))
      .slice(0, MAX_LINES);
  }

  private async lines(photo: Picture): Promise<Line[]> {
    // Des lignes de longueur voisine ensemble : moins de vide à calculer
    const boxes = (await this.find(photo)).toSorted((a, b) => a.width / a.height - b.width / b.height);
    const lines: Line[] = [];
    for (let i = 0; i < boxes.length; i += LINES_AT_ONCE) lines.push(...(await this.recognize(photo, boxes.slice(i, i + LINES_AT_ONCE))));
    return lines;
  }

  private async find(photo: Picture): Promise<Box[]> {
    const ratio = Math.min(1, SEARCH_SIDE / Math.max(photo.width, photo.height));
    // Le modèle veut des côtés multiples de 32
    const side = (length: number) => Math.max(32, Math.round((length * ratio) / 32) * 32);
    const [width, height] = [side(photo.width), side(photo.height)];
    const small = await sharp(photo.data, { raw: { width: photo.width, height: photo.height, channels: 3 } })
      .resize(width, height, { fit: 'fill' })
      .raw()
      .toBuffer();
    const size = width * height;
    const input = new Float32Array(3 * size);
    for (let i = 0; i < size; i++)
      for (let c = 0; c < 3; c++)
        // Bleu, vert, rouge : l'ordre de l'entraînement
        input[c * size + i] = ((small[i * 3 + 2 - c] ?? 0) / 255 - (MEAN[c] ?? 0)) / (DEVIATION[c] ?? 1);
    const map = await run(this.finder, new Tensor('float32', input, [1, 3, height, width]));
    const [scaleX, scaleY] = [photo.width / width, photo.height / height];
    return blobs(map.data, width, height, PIXEL_THRESHOLD)
      .filter(({ score }) => score >= BOX_THRESHOLD)
      .map(({ points }) => smallestBox(points))
      .filter((box) => Math.min(box.width, box.height) >= 3)
      .map((box) => {
        // Le modèle dessine des lignes amincies : on leur rend leur marge
        const margin = (box.width * box.height * UNCLIP) / (box.width + box.height);
        return {
          center: { x: box.center.x * scaleX, y: box.center.y * scaleY },
          width: (box.width + margin) * scaleX,
          height: (box.height + margin) * scaleY,
          angle: box.angle,
        };
      });
  }

  private async recognize(photo: Picture, boxes: Box[]): Promise<Line[]> {
    const widths = boxes.map(({ width, height }) => Math.min(MAX_LINE_WIDTH, Math.max(16, Math.ceil((LINE_HEIGHT * width) / height))));
    const width = Math.max(...widths);
    const input = new Float32Array(boxes.length * 3 * LINE_HEIGHT * width);
    boxes.forEach((box, n) => cut(photo, box, widths[n] ?? 0, width, input.subarray(n * 3 * LINE_HEIGHT * width)));
    const { data, dims } = await run(this.reader, new Tensor('float32', input, [boxes.length, 3, LINE_HEIGHT, width]));
    const steps = dims[1] ?? 0;
    const length = data.length / boxes.length;
    return boxes.map((box, n) => ({ ...decode(data.subarray(n * length, (n + 1) * length), steps, this.characters), box }));
  }
}

const confidence = (lines: Line[]): number => lines.reduce((sum, line) => sum + line.confidence, 0) / lines.length;

async function picture(image: Sharp): Promise<Picture> {
  const { data, info } = await image.clone().toColourspace('srgb').flatten({ background: '#fff' }).raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height };
}

async function run(session: InferenceSession, input: Tensor): Promise<{ data: Float32Array; dims: readonly number[] }> {
  const output = (await session.run({ [session.inputNames[0] ?? '']: input }))[session.outputNames[0] ?? ''];
  if (!(output?.data instanceof Float32Array)) throw new Error('modèle : réponse inattendue');
  return { data: output.data, dims: output.dims };
}

/** Découpe une ligne, redressée et ramenée à la hauteur du modèle ; chaque point est la moyenne de ceux qu'il couvre. */
function cut(photo: Picture, box: Box, width: number, stride: number, out: Float32Array): void {
  const cos = Math.cos(box.angle);
  const sin = Math.sin(box.angle);
  const [stepX, stepY] = [box.width / width, box.height / LINE_HEIGHT];
  const samples = Math.min(4, Math.max(1, Math.round(stepY)));
  const plane = LINE_HEIGHT * stride;
  for (let y = 0; y < LINE_HEIGHT; y++)
    for (let x = 0; x < width; x++) {
      const sum = [0, 0, 0];
      for (let sy = 0; sy < samples; sy++)
        for (let sx = 0; sx < samples; sx++) {
          const u = (x + (sx + 0.5) / samples) * stepX - box.width / 2;
          const v = (y + (sy + 0.5) / samples) * stepY - box.height / 2;
          addPoint(photo, box.center.x + u * cos - v * sin, box.center.y + u * sin + v * cos, sum);
        }
      for (let c = 0; c < 3; c++) out[c * plane + y * stride + x] = (sum[2 - c] ?? 0) / (samples * samples) / 127.5 - 1;
    }
}

/** Ajoute la couleur d'un point, interpolée entre ses quatre voisins. */
function addPoint({ data, width, height }: Picture, x: number, y: number, sum: number[]): void {
  const left = Math.min(width - 1, Math.max(0, x - 0.5));
  const top = Math.min(height - 1, Math.max(0, y - 0.5));
  const [x0, y0] = [Math.floor(left), Math.floor(top)];
  const [x1, y1] = [Math.min(width - 1, x0 + 1), Math.min(height - 1, y0 + 1)];
  const [fx, fy] = [left - x0, top - y0];
  for (let c = 0; c < 3; c++) {
    const at = (px: number, py: number) => data[(py * width + px) * 3 + c] ?? 0;
    sum[c] = (sum[c] ?? 0) + (at(x0, y0) * (1 - fx) + at(x1, y0) * fx) * (1 - fy) + (at(x0, y1) * (1 - fx) + at(x1, y1) * fx) * fy;
  }
}
