import { parseGeminiResponse, VertexGeminiModel } from './vertex-gemini.js';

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
    expect(model.request({ a: 1 })).toMatchObject({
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
});
