import { z } from 'zod';

import type { GcpHttp } from '../gcp/http.js';
import { SYSTEM_PROMPT, userPrompt } from './prompts.js';

// Appel de Gemini sur Vertex AI (ADR 0019 : Gemini jusqu'au lancement). Seul module qui connaît le format de
// Vertex AI ; la bascule vers Claude ajoutera un autre adaptateur derrière la même interface `DiagnosisModel`.
// Noms des champs vérifiés sur les types du SDK officiel @google/genai (pas d'appel réel pendant le développement).

export interface ModelUsage {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export type ModelResponse =
  | { ok: true; text: string; usage: ModelUsage; modelVersion: string | null }
  | { ok: false; reason: string; usage: ModelUsage };

export interface DiagnosisModel {
  readonly name: string;
  generate(context: unknown, signal: AbortSignal): Promise<ModelResponse>;
}

export interface GeminiOptions {
  projectId: string;
  location: string;
  model: string;
  maxOutputTokens: number;
}

const responseSchema = z.looseObject({
  candidates: z
    .array(
      z.looseObject({
        finishReason: z.string().optional(),
        content: z
          .looseObject({ parts: z.array(z.looseObject({ text: z.string().optional() })).optional() })
          .optional(),
      }),
    )
    .optional(),
  promptFeedback: z.looseObject({ blockReason: z.string().optional() }).optional(),
  usageMetadata: z
    .looseObject({
      promptTokenCount: z.number().optional(),
      candidatesTokenCount: z.number().optional(),
      thoughtsTokenCount: z.number().optional(),
      totalTokenCount: z.number().optional(),
    })
    .optional(),
  modelVersion: z.string().optional(),
});

export class VertexGeminiModel implements DiagnosisModel {
  readonly name: string;

  constructor(
    private readonly http: GcpHttp,
    private readonly options: GeminiOptions,
  ) {
    this.name = `vertex:${options.model}`;
  }

  endpoint(): string {
    const { location, projectId, model } = this.options;
    const host = location === 'global' ? 'aiplatform.googleapis.com' : `${location}-aiplatform.googleapis.com`;
    return `https://${host}/v1/projects/${projectId}/locations/${location}/publishers/google/models/${model}:generateContent`;
  }

  request(context: unknown): object {
    return {
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt(context) }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        maxOutputTokens: this.options.maxOutputTokens,
        temperature: 0,
      },
    };
  }

  async generate(context: unknown, signal: AbortSignal): Promise<ModelResponse> {
    const raw = await this.http.post(this.endpoint(), this.request(context), signal);
    return parseGeminiResponse(raw);
  }
}

export function parseGeminiResponse(raw: unknown): ModelResponse {
  const parsed = responseSchema.safeParse(raw);
  const empty: ModelUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };
  if (!parsed.success) return { ok: false, reason: 'response_format', usage: empty };
  const { candidates, promptFeedback, usageMetadata, modelVersion } = parsed.data;
  const usage: ModelUsage = {
    promptTokens: usageMetadata?.promptTokenCount ?? 0,
    outputTokens: (usageMetadata?.candidatesTokenCount ?? 0) + (usageMetadata?.thoughtsTokenCount ?? 0),
    totalTokens: usageMetadata?.totalTokenCount ?? 0,
  };
  if (promptFeedback?.blockReason) return { ok: false, reason: 'blocked', usage };
  const first = candidates?.[0];
  if (!first) return { ok: false, reason: 'no_candidate', usage };
  // Toute fin autre que STOP (MAX_TOKENS, SAFETY…) donne une réponse incomplète ou filtrée : refusée
  if (first.finishReason !== 'STOP') return { ok: false, reason: `finish_${first.finishReason ?? 'missing'}`, usage };
  const text = (first.content?.parts ?? []).map((p) => p.text ?? '').join('');
  if (!text.trim()) return { ok: false, reason: 'empty', usage };
  return { ok: true, text, usage, modelVersion: modelVersion ?? null };
}
