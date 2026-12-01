import { JwtService } from '@nestjs/jwt';
import { TokenService } from './token.service.js';

describe('TokenService', () => {
  const service = new TokenService(new JwtService({ secret: 'x'.repeat(40) }));

  it('signe et vérifie un access token', async () => {
    const token = await service.signAccessToken({
      sub: 'user-1',
      sid: 'session-1',
    });
    expect(await service.verifyAccessToken(token)).toEqual({
      sub: 'user-1',
      sid: 'session-1',
    });
  });

  it('refuse un jeton signé avec une autre clé', async () => {
    const other = new TokenService(new JwtService({ secret: 'y'.repeat(40) }));
    const token = await other.signAccessToken({
      sub: 'user-1',
      sid: 'session-1',
    });
    await expect(service.verifyAccessToken(token)).rejects.toThrow();
  });

  it('génère des refresh tokens uniques et n’en stocke que l’empreinte', () => {
    const a = service.generateRefreshToken();
    const b = service.generateRefreshToken();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(43);
    expect(service.hashRefreshToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(service.hashRefreshToken(a)).not.toContain(a);
  });
});
