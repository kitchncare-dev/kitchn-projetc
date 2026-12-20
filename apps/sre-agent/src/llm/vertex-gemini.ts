import { z } from 'zod';

import type { GcpHttp } from '../gcp/http.js';
import { FINAL_ANSWER_REQUEST, SYSTEM_PROMPT, userPrompt } from './prompts.js';

// Appel de Gemini sur Vertex AI (ADR 0019 : Gemini jusqu'au lancement). Seul module qui connaît le format de
// Vertex AI ; la bascule vers Claude ajoutera un autre adaptateur derrière la même interface `DiagnosisModel`.
//
// Enquête (lot 3 bis, ADR 0021) : le modèle peut appeler des outils de LECTURE d'un catalogue fermé (appel de
// fonctions de Gemini), au plus `maxCalls` fois. Les tours d'enquête sont envoyés sans format de réponse imposé ;
// la réponse finale est demandée en JSON, outils interdits (mode NONE). Les parties renvoyées par le modèle
// sont réémises telles quelles : Gemini 3 exige qu'on lui rende ses signatures de raisonnement (thoughtSignature).

export interface ModelUsage {
  promptTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export type ModelResponse =
  | { ok: true; text: string; usage: ModelUsage; modelVersion: string | null }
  | { ok: false; reason: string; usage: ModelUsage };

/** Paramètre d'un outil : toujours une valeur choisie dans une liste fermée. */
export interface ToolParameter {
  description: string;
  enum: string[];
}

export interface ToolDeclaration {
  name: string;
  description: string;
  parameters: Record<string, ToolParameter>;
}

/** Outils d'enquête offerts au modèle pour un diagnostic. */
export interface ToolSession {
  declarations: ToolDeclaration[];
  maxCalls: number;
  /** Faux quand le temps restant ne permet plus d'enquêter : la réponse finale est alors demandée. */
  canInvestigate(): boolean;
  /** Exécute un appel ; renvoie toujours un objet (résultat ou erreur), jamais d'exception. */
  execute(name: string, args: unknown, signal: AbortSignal): Promise<object>;
}

export interface DiagnosisModel {
  readonly name: string;
  generate(context: unknown, signal: AbortSignal, tools?: ToolSession): Promise<ModelResponse>;
}

export interface GeminiOptions {
  projectId: string;
  location: string;
  model: string;
  maxOutputTokens: number;
}

const partSchema = z.looseObject({
  text: z.string().optional(),
  thought: z.boolean().optional(),
  functionCall: z
    .looseObject({ name: z.string(), args: z.unknown().optional(), id: z.string().optional() })
    .optional(),
});

const responseSchema = z.looseObject({
  candidates: z
    .array(
      z.looseObject({
        finishReason: z.string().optional(),
        content: z.looseObject({ parts: z.array(partSchema).optional() }).optional(),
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

type Part = z.infer<typeof partSchema>;
type Content = { role: 'user' | 'model'; parts: object[] };

/** Un tour de modèle lu : texte, appels d'outils, ou échec. */
export type Turn =
  | { kind: 'text'; text: string; parts: Part[]; usage: ModelUsage; modelVersion: string | null }
  | { kind: 'calls'; parts: Part[]; calls: { name: string; args: unknown; id?: string }[]; usage: ModelUsage }
  | { kind: 'error'; reason: string; usage: ModelUsage };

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

  /**
   * Corps de la requête. `investigate` : outils permis, sans format imposé. Sinon : réponse finale en JSON ;
   * si des outils ont été déclarés plus tôt dans l'échange, ils restent déclarés mais interdits (mode NONE).
   */
  request(contents: Content[], tools: ToolDeclaration[] | null, investigate: boolean): object {
    const generationConfig = {
      maxOutputTokens: this.options.maxOutputTokens,
      temperature: 0,
      ...(investigate ? {} : { responseMimeType: 'application/json' }),
    };
    return {
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents,
      ...(tools
        ? {
            tools: [{ functionDeclarations: tools.map(toFunctionDeclaration) }],
            toolConfig: { functionCallingConfig: { mode: investigate ? 'AUTO' : 'NONE' } },
          }
        : {}),
      generationConfig,
    };
  }

  async generate(context: unknown, signal: AbortSignal, tools?: ToolSession): Promise<ModelResponse> {
    const usage: ModelUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };
    const contents: Content[] = [{ role: 'user', parts: [{ text: userPrompt(context) }] }];
    const declarations = tools && tools.maxCalls > 0 && tools.declarations.length > 0 ? tools.declarations : null;
    let callsLeft = declarations && tools ? tools.maxCalls : 0;
    let askedForJson = false;

    // Au plus : un tour par appel d'outil, un tour où le modèle répond en texte libre, un tour final en JSON
    const maxRounds = callsLeft + 3;
    for (let round = 0; round < maxRounds; round += 1) {
      const investigate = declarations !== null && callsLeft > 0 && !askedForJson && (tools?.canInvestigate() ?? false);
      const raw = await this.http.post(this.endpoint(), this.request(contents, declarations, investigate), signal);
      const turn = parseGeminiTurn(raw);
      addUsage(usage, turn.usage);

      if (turn.kind === 'error') return { ok: false, reason: turn.reason, usage };
      if (turn.kind === 'text') {
        const text = stripFence(turn.text);
        if (!investigate || isJsonObject(text)) return { ok: true, text, usage, modelVersion: turn.modelVersion };
        // Réponse libre pendant l'enquête : on demande l'objet JSON final
        contents.push({ role: 'model', parts: turn.parts }, { role: 'user', parts: [{ text: FINAL_ANSWER_REQUEST }] });
        askedForJson = true;
        continue;
      }
      if (!investigate || !tools) return { ok: false, reason: 'unexpected_function_call', usage };

      contents.push({ role: 'model', parts: turn.parts });
      const responses: object[] = [];
      for (const call of turn.calls) {
        let response: object;
        if (callsLeft <= 0) {
          response = { error: 'call_limit_reached' };
        } else {
          callsLeft -= 1;
          response = await tools.execute(call.name, call.args, signal);
        }
        responses.push({ functionResponse: { name: call.name, ...(call.id ? { id: call.id } : {}), response } });
      }
      contents.push({ role: 'user', parts: responses });
    }
    return { ok: false, reason: 'too_many_rounds', usage };
  }
}

function toFunctionDeclaration(tool: ToolDeclaration): object {
  const names = Object.keys(tool.parameters);
  return {
    name: tool.name,
    description: tool.description,
    parameters: {
      type: 'OBJECT',
      properties: Object.fromEntries(
        Object.entries(tool.parameters).map(([key, p]) => [key, { type: 'STRING', format: 'enum', description: p.description, enum: p.enum }]),
      ),
      required: names,
    },
  };
}

/** Lit un tour du modèle. Toute fin autre que STOP (MAX_TOKENS, SAFETY…) est refusée. */
export function parseGeminiTurn(raw: unknown): Turn {
  const parsed = responseSchema.safeParse(raw);
  const empty: ModelUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };
  if (!parsed.success) return { kind: 'error', reason: 'response_format', usage: empty };
  const { candidates, promptFeedback, usageMetadata, modelVersion } = parsed.data;
  const usage: ModelUsage = {
    promptTokens: usageMetadata?.promptTokenCount ?? 0,
    outputTokens: (usageMetadata?.candidatesTokenCount ?? 0) + (usageMetadata?.thoughtsTokenCount ?? 0),
    totalTokens: usageMetadata?.totalTokenCount ?? 0,
  };
  if (promptFeedback?.blockReason) return { kind: 'error', reason: 'blocked', usage };
  const first = candidates?.[0];
  if (!first) return { kind: 'error', reason: 'no_candidate', usage };
  if (first.finishReason !== 'STOP') return { kind: 'error', reason: `finish_${first.finishReason ?? 'missing'}`, usage };
  const parts = first.content?.parts ?? [];
  const calls = parts.flatMap((p) =>
    p.functionCall ? [{ name: p.functionCall.name, args: p.functionCall.args, id: p.functionCall.id }] : [],
  );
  if (calls.length > 0) return { kind: 'calls', parts, calls, usage };
  const text = parts
    .filter((p) => p.thought !== true)
    .map((p) => p.text ?? '')
    .join('');
  if (!text.trim()) return { kind: 'error', reason: 'empty', usage };
  return { kind: 'text', text, parts, usage, modelVersion: modelVersion ?? null };
}

/** Lecture d'une réponse sans outil (compatibilité, tests). */
export function parseGeminiResponse(raw: unknown): ModelResponse {
  const turn = parseGeminiTurn(raw);
  if (turn.kind === 'text') return { ok: true, text: turn.text, usage: turn.usage, modelVersion: turn.modelVersion };
  return { ok: false, reason: turn.kind === 'calls' ? 'unexpected_function_call' : turn.reason, usage: turn.usage };
}

/** Retire un bloc de code Markdown autour d'un JSON (« ```json … ``` »), fréquent sans format imposé. */
export function stripFence(text: string): string {
  const match = /^\s*```(?:json)?\s*([\s\S]*?)\s*```\s*$/i.exec(text);
  return match?.[1] ?? text.trim();
}

function isJsonObject(text: string): boolean {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    return false;
  }
}

function addUsage(total: ModelUsage, add: ModelUsage): void {
  total.promptTokens += add.promptTokens;
  total.outputTokens += add.outputTokens;
  total.totalTokens += add.totalTokens;
}
