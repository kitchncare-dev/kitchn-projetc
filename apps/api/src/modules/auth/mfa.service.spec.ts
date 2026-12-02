import type { PrismaService } from '../../core/database/prisma.service.js';
import type { AuditService } from '../audit/audit.service.js';
import type { PermissionsService } from '../permissions/permissions.service.js';
import type { UsersService } from '../users/users.service.js';
import type { AuthService } from './auth.service.js';
import { MfaCipher } from './mfa-crypto.js';
import { MfaService } from './mfa.service.js';
import type { PasswordService } from './password.service.js';
import { totpCode, totpStep } from './totp.js';

const KEY = 'clé de test MFA suffisamment longue pour AES';
const SECRET = Buffer.from('0123456789abcdefghij');
const auth = { userId: 'user-1', sessionId: 'session-1' };

function setup(consumed: boolean, serviceKey = KEY) {
  process.env.MFA_ENCRYPTION_KEY = serviceKey;
  const record = vi.fn();
  const markSessionMfaVerified = vi.fn();
  const service = new MfaService(
    {
      client: { $transaction: (fn: (t: object) => unknown) => fn({}) },
    } as unknown as PrismaService,
    {
      getById: vi.fn().mockResolvedValue({
        id: 'user-1',
        mfaEnabledAt: new Date(),
        mfaSecretEncrypted: new MfaCipher(KEY).encrypt(SECRET, 'user-1'),
      }),
      consumeMfaStep: vi.fn().mockResolvedValue(consumed),
    } as unknown as UsersService,
    { markSessionMfaVerified } as unknown as AuthService,
    {} as unknown as PasswordService,
    {} as unknown as PermissionsService,
    { record } as unknown as AuditService,
  );
  return { service, record, markSessionMfaVerified };
}

describe('MfaService.verify', () => {
  afterEach(() => {
    delete process.env.MFA_ENCRYPTION_KEY;
  });

  it('valide la session avec un code correct et non rejoué', async () => {
    const { service, markSessionMfaVerified } = setup(true);
    const result = await service.verify(auth, totpCode(SECRET, totpStep()));
    expect(result).toEqual({
      enabled: true,
      session_verified: true,
      recovery_phrase: null,
    });
    expect(markSessionMfaVerified).toHaveBeenCalledWith(
      'user-1',
      'session-1',
      {},
    );
  });

  it('refuse un code rejoué et l’audite', async () => {
    const { service, record, markSessionMfaVerified } = setup(false);
    await expect(
      service.verify(auth, totpCode(SECRET, totpStep())),
    ).rejects.toMatchObject({ response: { code: 'invalid_mfa_code' } });
    expect(markSessionMfaVerified).not.toHaveBeenCalled();
    expect(record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'auth.mfa_failed',
        after: { reason: 'code_reused' },
      }),
    );
  });

  it('signale un secret illisible (clé changée)', async () => {
    const { service } = setup(true, 'une autre clé, elle aussi assez longue');
    await expect(service.verify(auth, '123456')).rejects.toMatchObject({
      response: { code: 'mfa_secret_unreadable' },
    });
  });
});
