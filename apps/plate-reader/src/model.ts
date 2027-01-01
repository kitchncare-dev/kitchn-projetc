export type ImageType = 'image/jpeg' | 'image/png' | 'image/webp';

/** Consigne de lecture de texte de PaddleOCR-VL. */
const PROMPT = 'OCR:';
/** Une plaque tient en une centaine de jetons ; la limite coupe une réponse qui se répète. */
const MAX_TOKENS = 1_024;
const MAX_LINES = 200;
/** L'API attend 120 s en tout. */
export const READ_TIMEOUT_MS = 110_000;

/** Lignes du texte rendu : les balises de tableau du modèle deviennent des sauts de ligne et de grands espaces. */
export function toLines(text: string): string[] {
  return text
    .replace(/<nl>/gu, '\n')
    .replace(/<[a-z]cel>/gu, '  ')
    .split('\n')
    .map((line) => line.trim().slice(0, 300))
    .filter(Boolean)
    .slice(0, MAX_LINES);
}

/** PaddleOCR-VL, servi par llama-server dans le même conteneur. */
export class PlateModel {
  constructor(private readonly url: string) {}

  async ready(): Promise<boolean> {
    try {
      return (await fetch(`${this.url}/health`, { signal: AbortSignal.timeout(2_000) })).ok;
    } catch {
      return false;
    }
  }

  async read(image: Buffer, type: ImageType): Promise<string[]> {
    const response = await fetch(`${this.url}/v1/chat/completions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      signal: AbortSignal.timeout(READ_TIMEOUT_MS),
      body: JSON.stringify({
        temperature: 0,
        max_tokens: MAX_TOKENS,
        // Rien d'une photo ne reste en mémoire pour la suivante
        cache_prompt: false,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'image_url', image_url: { url: `data:${type};base64,${image.toString('base64')}` } },
              { type: 'text', text: PROMPT },
            ],
          },
        ],
      }),
    });
    if (!response.ok) throw new Error(`modèle : HTTP ${response.status}`);
    const body = (await response.json()) as { choices?: { message?: { content?: unknown } }[] };
    const text = body.choices?.[0]?.message?.content;
    if (typeof text !== 'string') throw new Error('modèle : réponse inattendue');
    return toLines(text);
  }
}
