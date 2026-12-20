import { httpErrorMessage } from './http.js';

describe('httpErrorMessage', () => {
  it('met le code HTTP et le statut de Google en tête, avant le chemin', () => {
    const url = 'https://aiplatform.googleapis.com/v1/projects/p/locations/global/publishers/google/models/m:generateContent';
    expect(httpErrorMessage(429, 'RESOURCE_EXHAUSTED', 'POST', url)).toBe(
      'HTTP 429 RESOURCE_EXHAUSTED POST /v1/projects/p/locations/global/publishers/google/models/m:generateContent',
    );
    expect(httpErrorMessage(500, null, 'GET', 'https://example.com/a?b=c')).toBe('HTTP 500 GET /a');
  });
});
