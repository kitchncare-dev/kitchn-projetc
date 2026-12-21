import type { Storage } from '@google-cloud/storage';
import { contentDisposition, SIGNED_URL_TTL_MS } from './file-storage.js';
import { GcsFileStorage } from './gcs-file-storage.js';

function fakeStorage() {
  const save = vi.fn().mockResolvedValue(undefined);
  const getSignedUrl = vi
    .fn()
    .mockResolvedValue(['https://storage.example/signé']);
  const remove = vi.fn().mockResolvedValue([{}]);
  const file = vi.fn().mockReturnValue({ save, getSignedUrl, delete: remove });
  const bucket = vi.fn().mockReturnValue({ file });
  return {
    storage: { bucket } as unknown as Storage,
    bucket,
    file,
    save,
    getSignedUrl,
    remove,
  };
}

describe('GcsFileStorage', () => {
  it('efface un objet (rétention, ADR 0025) ; un objet déjà absent n’est pas une erreur', async () => {
    const fake = fakeStorage();
    await new GcsFileStorage('b', fake.storage).delete('ephemeral/org/o/k');
    expect(fake.file).toHaveBeenCalledWith('ephemeral/org/o/k');
    expect(fake.remove).toHaveBeenCalledWith({ ignoreNotFound: true });
  });

  it('crée l’objet sans jamais en remplacer un existant', async () => {
    const fake = fakeStorage();
    await new GcsFileStorage('kitchn-dev-515310-files', fake.storage).save(
      'org/o/k',
      Buffer.from('x'),
      'image/png',
    );
    expect(fake.bucket).toHaveBeenCalledWith('kitchn-dev-515310-files');
    expect(fake.file).toHaveBeenCalledWith('org/o/k');
    expect(fake.save).toHaveBeenCalledWith(
      Buffer.from('x'),
      expect.objectContaining({
        contentType: 'image/png',
        resumable: false,
        preconditionOpts: { ifGenerationMatch: 0 },
      }),
    );
  });

  it('signe un lien V4 de lecture, de 5 minutes, avec le nom du fichier', async () => {
    const fake = fakeStorage();
    const before = Date.now();
    const link = await new GcsFileStorage('b', fake.storage).signedReadUrl(
      'org/o/k',
      {
        fileName: 'garantie été.pdf',
        contentType: 'application/pdf',
      },
    );
    expect(link.url).toBe('https://storage.example/signé');
    expect(link.expiresAt.getTime() - before).toBeGreaterThanOrEqual(
      SIGNED_URL_TTL_MS - 50,
    );
    expect(fake.getSignedUrl).toHaveBeenCalledWith(
      expect.objectContaining({
        version: 'v4',
        action: 'read',
        responseType: 'application/pdf',
        responseDisposition: contentDisposition('garantie été.pdf'),
      }),
    );
  });
});

describe('contentDisposition', () => {
  it('encode le nom pour l’en-tête HTTP (RFC 5987), avec un repli ASCII', () => {
    expect(contentDisposition('garantie été.pdf')).toBe(
      'inline; filename="garantie _t_.pdf"; filename*=UTF-8\'\'garantie%20%C3%A9t%C3%A9.pdf',
    );
  });
});
