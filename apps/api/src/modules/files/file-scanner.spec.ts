import type { GoogleAuth } from 'google-auth-library';
import { vi } from 'vitest';
import { resolveFileScannerUrl } from './file-scan-config.js';
import { HttpFileScanner } from './file-scanner.js';

const URL_ = 'https://file-scanner.example.test';

function scannerAnswering(data: unknown) {
  const request = vi.fn().mockResolvedValue({ data });
  const getIdTokenClient = vi.fn().mockResolvedValue({ request });
  const auth = { getIdTokenClient } as unknown as Pick<
    GoogleAuth,
    'getIdTokenClient'
  >;
  return {
    scanner: new HttpFileScanner(URL_, auth),
    request,
    getIdTokenClient,
  };
}

describe('Service d’analyse antivirus (ADR 0028)', () => {
  it('appelle le service avec un jeton d’identité et lit son verdict', async () => {
    const { scanner, request, getIdTokenClient } = scannerAnswering({
      status: 'INFECTED',
      signature: 'Eicar-Test-Signature',
    });
    await expect(scanner.scan('org/a/b')).resolves.toEqual({
      status: 'INFECTED',
      signature: 'Eicar-Test-Signature',
    });
    expect(getIdTokenClient).toHaveBeenCalledWith(URL_);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        url: `${URL_}/scan`,
        method: 'POST',
        data: { key: 'org/a/b' },
      }),
    );
  });

  it.each([null, '', {}, { status: 'OK' }, '<html>'])(
    'ne déduit jamais « sain » d’une réponse inattendue (%j)',
    async (answer) => {
      await expect(
        scannerAnswering(answer).scanner.scan('org/a/b'),
      ).rejects.toThrow('Réponse inattendue');
    },
  );

  it('exige une adresse https sans chemin ; absente, l’analyse est désactivée', () => {
    expect(resolveFileScannerUrl({})).toBeNull();
    expect(resolveFileScannerUrl({ FILE_SCANNER_URL: `${URL_}/` })).toBe(URL_);
    for (const value of ['http://file-scanner.test', `${URL_}/scan`])
      expect(() => resolveFileScannerUrl({ FILE_SCANNER_URL: value })).toThrow(
        'FILE_SCANNER_URL invalide',
      );
  });
});
