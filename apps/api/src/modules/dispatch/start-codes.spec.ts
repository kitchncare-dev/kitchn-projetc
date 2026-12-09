import {
  newStartCode,
  startCodeError,
  startCodePurpose,
} from './start-codes.service.js';

describe('code de démarrage', () => {
  it('4 chiffres, zéros compris', () => {
    for (let i = 0; i < 200; i += 1)
      expect(newStartCode()).toMatch(/^[0-9]{4}$/);
  });

  it('sert avant l’arrivée, puis seulement pour une intervention planifiée pas encore démarrée', () => {
    const state = (
      arrived: boolean,
      quoteStatus: string | null,
      interventionStarted = false,
    ) => startCodePurpose({ arrived, quoteStatus, interventionStarted });
    expect(state(false, null)).toBe('ARRIVAL');
    expect(state(true, null)).toBeNull();
    expect(state(true, 'PENDING')).toBeNull();
    expect(state(true, 'ACCEPTED')).toBeNull();
    expect(state(true, 'SCHEDULED')).toBe('SCHEDULED_START');
    expect(state(true, 'SCHEDULED', true)).toBeNull();
  });

  it('erreurs renvoyées au technicien', () => {
    expect(startCodeError('ok')).toBeNull();
    expect(startCodeError('invalid')?.getStatus()).toBe(422);
    expect(startCodeError('locked')?.getStatus()).toBe(409);
    expect(startCodeError('missing')?.getStatus()).toBe(409);
  });
});
