import { PasswordService } from './password.service.js';

describe('PasswordService', () => {
  const service = new PasswordService();

  it('hache en Argon2id et vérifie le bon mot de passe', async () => {
    const hash = await service.hash('un mot de passe solide');
    expect(hash.startsWith('$argon2id$')).toBe(true);
    expect(await service.verify(hash, 'un mot de passe solide')).toBe(true);
    expect(await service.verify(hash, 'un autre mot de passe')).toBe(false);
  });

  it('refuse toujours quand le compte n’existe pas', async () => {
    expect(await service.verify(null, 'peu importe')).toBe(false);
  });
});
