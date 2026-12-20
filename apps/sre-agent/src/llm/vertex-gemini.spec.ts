import { parseGeminiResponse, stripFence, VertexGeminiModel, type ToolSession } from './vertex-gemini.js';

const usage = { promptTokenCount: 1000, candidatesTokenCount: 150, thoughtsTokenCount: 50, totalTokenCount: 1200 };

describe('Gemini sur Vertex AI', () => {
  it('construit la requête et le point d\u2019accès régional', () => {
    const model = new VertexGeminiModel({ get: vi.fn(), post: vi.fn() }, {
      projectId: 'kitchn-aiops-dev',
      location: 'europe-west1',
      model: 'modele-test',
      maxOutputTokens: 2048,
    });
    expect(model.endpoint()).toBe(
      'https://europe-west1-aiplatform.googleapis.com/v1/projects/kitchn-aiops-dev/locations/europe-west1/publishers/google/models/modele-test:generateContent',
    );
    const request = model.request([{ role: 'user', parts: [{ text: '<contexte>\n{"a":1}\n</contexte>' }] }], null, false);
    expect(request).not.toHaveProperty('tools');
    expect(request).toMatchObject({
      systemInstruction: { parts: [{}] },
      contents: [{ role: 'user', parts: [{ text: '<contexte>\n{"a":1}\n</contexte>' }] }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: 2048, temperature: 0 },
    });
  });

  it('lit une réponse complète et compte les jetons', () => {
    const r = parseGeminiResponse({
      candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"a":' }, { text: '1}' }] } }],
      usageMetadata: usage,
      modelVersion: 'v1',
    });
    expect(r).toEqual({
      ok: true,
      text: '{"a":1}',
      usage: { promptTokens: 1000, outputTokens: 200, totalTokens: 1200 },
      modelVersion: 'v1',
    });
  });

  it('refuse une réponse coupée, filtrée, bloquée ou vide', () => {
    expect(parseGeminiResponse({ candidates: [{ finishReason: 'MAX_TOKENS', content: { parts: [{ text: '{' }] } }] })).toMatchObject({
      ok: false,
      reason: 'finish_MAX_TOKENS',
    });
    expect(parseGeminiResponse({ candidates: [{ finishReason: 'SAFETY' }] })).toMatchObject({ ok: false });
    expect(parseGeminiResponse({ promptFeedback: { blockReason: 'OTHER' } })).toMatchObject({ ok: false, reason: 'blocked' });
    expect(parseGeminiResponse({ candidates: [] })).toMatchObject({ ok: false, reason: 'no_candidate' });
    expect(parseGeminiResponse('n\u2019importe quoi')).toMatchObject({ ok: false, reason: 'response_format' });
  });

  it('retire le bloc de code autour d\u2019un JSON', () => {
    expect(stripFence('```json\n{"a":1}\n```')).toBe('{"a":1}');
    expect(stripFence(' {"a":1} ')).toBe('{"a":1}');
  });
});

describe('Enquête par appel de fonctions', () => {
  const options = { projectId: 'p', location: 'global', model: 'm', maxOutputTokens: 2048 };
  const call = (name: string, args: object) => ({
    candidates: [
      {
        finishReason: 'STOP',
        content: { role: 'model', parts: [{ functionCall: { name, args }, thoughtSignature: 'sig-123' }] },
      },
    ],
    usageMetadata: usage,
  });
  const text = (t: string) => ({
    candidates: [{ finishReason: 'STOP', content: { parts: [{ text: t }] } }],
    usageMetadata: usage,
  });
  const session = (maxCalls: number, can = true): ToolSession & { executed: unknown[] } => {
    const executed: unknown[] = [];
    return {
      executed,
      maxCalls,
      declarations: [{ name: 'get_revisions', description: 'd', parameters: { component: { description: 'c', enum: ['my-api'] } } }],
      canInvestigate: () => can,
      execute: (name, args) => {
        executed.push({ name, args });
        return Promise.resolve({ component: 'my-api', result: [] });
      },
    };
  };

  it('exécute les appels, rend les parties du modèle telles quelles, puis lit la réponse', async () => {
    const bodies: Record<string, unknown>[] = [];
    const replies = [call('get_revisions', { component: 'my-api' }), text('```json\n{"a":1}\n```')];
    const http = { get: vi.fn(), post: vi.fn((_u: string, body: unknown) => (bodies.push(body as Record<string, unknown>), Promise.resolve(replies.shift()))) };
    const tools = session(6);
    const r = await new VertexGeminiModel(http, options).generate({ a: 1 }, AbortSignal.timeout(1000), tools);
    expect(r).toMatchObject({ ok: true, text: '{"a":1}', usage: { totalTokens: 2400 } });
    expect(tools.executed).toEqual([{ name: 'get_revisions', args: { component: 'my-api' } }]);
    expect(bodies[0]).toMatchObject({
      tools: [{ functionDeclarations: [{ name: 'get_revisions', parameters: { type: 'OBJECT', required: ['component'] } }] }],
      toolConfig: { functionCallingConfig: { mode: 'AUTO' } },
    });
    expect(bodies[0]?.generationConfig).not.toHaveProperty('responseMimeType');
    // Signature de raisonnement renvoyée sans modification, réponse de l'outil dans le tour suivant
    expect(bodies[1]?.contents).toEqual([
      expect.anything(),
      { role: 'model', parts: [{ functionCall: { name: 'get_revisions', args: { component: 'my-api' } }, thoughtSignature: 'sig-123' }] },
      { role: 'user', parts: [{ functionResponse: { name: 'get_revisions', response: { component: 'my-api', result: [] } } }] },
    ]);
  });

  it('demande la réponse finale en JSON, outils interdits, une fois les appels épuisés', async () => {
    const bodies: Record<string, unknown>[] = [];
    const replies = [call('get_revisions', { component: 'my-api' }), text('{"a":1}')];
    const http = { get: vi.fn(), post: vi.fn((_u: string, body: unknown) => (bodies.push(body as Record<string, unknown>), Promise.resolve(replies.shift()))) };
    const r = await new VertexGeminiModel(http, options).generate({}, AbortSignal.timeout(1000), session(1));
    expect(r).toMatchObject({ ok: true });
    expect(bodies[1]).toMatchObject({
      toolConfig: { functionCallingConfig: { mode: 'NONE' } },
      generationConfig: { responseMimeType: 'application/json' },
    });
  });

  it('n\u2019enquête pas quand le temps manque', async () => {
    const bodies: Record<string, unknown>[] = [];
    const http = { get: vi.fn(), post: vi.fn((_u: string, body: unknown) => (bodies.push(body as Record<string, unknown>), Promise.resolve(text('{"a":1}')))) };
    await new VertexGeminiModel(http, options).generate({}, AbortSignal.timeout(1000), session(6, false));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ toolConfig: { functionCallingConfig: { mode: 'NONE' } } });
  });

  it('redemande l\u2019objet JSON si le modèle répond en texte libre pendant l\u2019enquête', async () => {
    const replies = [text('Je pense que la base est arrêtée.'), text('{"a":1}')];
    const http = { get: vi.fn(), post: vi.fn(() => Promise.resolve(replies.shift())) };
    const r = await new VertexGeminiModel(http, options).generate({}, AbortSignal.timeout(1000), session(6));
    expect(r).toMatchObject({ ok: true, text: '{"a":1}' });
    expect(http.post).toHaveBeenCalledTimes(2);
  });
});
