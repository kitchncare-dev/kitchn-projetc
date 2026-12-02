import { resolveFilesBucket } from './files-config.js';

describe('resolveFilesBucket', () => {
  it('utilise FILES_BUCKET', () => {
    expect(
      resolveFilesBucket({ FILES_BUCKET: 'kitchn-dev-515310-files' }),
    ).toBe('kitchn-dev-515310-files');
  });

  it('refuse de démarrer sur Cloud Run sans bucket', () => {
    expect(() => resolveFilesBucket({ ENV: 'dev' })).toThrow('obligatoire');
  });

  it('garde les fichiers en mémoire hors de Cloud Run', () => {
    expect(resolveFilesBucket({})).toBeNull();
  });
});
