import { isWorkerProcess } from './process-role.js';

describe('isWorkerProcess', () => {
  it('worker seulement avec APP_PROCESS=worker', () => {
    expect(isWorkerProcess({ APP_PROCESS: 'worker' })).toBe(true);
    expect(isWorkerProcess({ APP_PROCESS: ' Worker ' })).toBe(true);
    expect(isWorkerProcess({ APP_PROCESS: 'api' })).toBe(false);
    expect(isWorkerProcess({})).toBe(false);
  });
});
