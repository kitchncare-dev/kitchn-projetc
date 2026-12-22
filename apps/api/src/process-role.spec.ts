import { isWorkerProcess, processRole } from './process-role.js';

describe('isWorkerProcess', () => {
  it('worker seulement avec APP_PROCESS=worker', () => {
    expect(isWorkerProcess({ APP_PROCESS: 'worker' })).toBe(true);
    expect(isWorkerProcess({ APP_PROCESS: ' Worker ' })).toBe(true);
    expect(isWorkerProcess({ APP_PROCESS: 'api' })).toBe(false);
    expect(isWorkerProcess({})).toBe(false);
  });
});

describe('processRole', () => {
  it('API par défaut, worker ou job vidéo sur demande', () => {
    expect(processRole({})).toBe('api');
    expect(processRole({ APP_PROCESS: 'inconnu' })).toBe('api');
    expect(processRole({ APP_PROCESS: 'worker' })).toBe('worker');
    expect(processRole({ APP_PROCESS: ' VIDEO ' })).toBe('video');
  });
});
