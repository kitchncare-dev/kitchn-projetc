import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import {
  attachSweepHeartbeat,
  SchedulerGuard,
  type SchedulerSpec,
} from './scheduler-guard.js';

const specs: SchedulerSpec[] = [
  { id: 'quotes-sweep', repeat: { every: 60_000 } },
  { id: 'nightly', repeat: { pattern: '0 3 * * *', tz: 'Europe/Paris' } },
];

/** File factice : les planifications existantes sont dans un ensemble, comme dans Redis. */
function fakeQueue(existing: string[] = []) {
  const schedulers = new Set(existing);
  return {
    name: 'quotes',
    schedulers,
    upsertJobScheduler: vi.fn((id: string) => {
      schedulers.add(id);
      return Promise.resolve(undefined as never);
    }),
    getJobScheduler: vi.fn((id: string) =>
      Promise.resolve(schedulers.has(id) ? ({ key: id } as never) : undefined),
    ),
  };
}
const logger = () => ({ log: vi.fn(), warn: vi.fn(), error: vi.fn() });

describe('SchedulerGuard', () => {
  it('crée toutes les planifications au démarrage', async () => {
    const queue = fakeQueue();
    const guard = new SchedulerGuard(queue, specs, logger());
    await guard.start();
    guard.stop();
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(2);
    expect(queue.upsertJobScheduler).toHaveBeenCalledWith(
      'quotes-sweep',
      { every: 60_000 },
      { name: 'quotes-sweep', opts: undefined },
    );
  });

  it('ne réécrit jamais une planification présente (son prochain passage ne bouge pas)', async () => {
    const queue = fakeQueue(['quotes-sweep', 'nightly']);
    const guard = new SchedulerGuard(queue, specs, logger());
    expect(await guard.restoreMissing()).toEqual([]);
    expect(queue.upsertJobScheduler).not.toHaveBeenCalled();
  });

  it('recrée seulement celles que Redis a perdues, et le journalise', async () => {
    const queue = fakeQueue(['nightly']);
    const log = logger();
    const guard = new SchedulerGuard(queue, specs, log);
    expect(await guard.restoreMissing()).toEqual(['quotes-sweep']);
    expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith(
      'scheduler_restored queue=quotes job=quotes-sweep',
    );
  });

  it('vérifie toutes les 5 minutes après un Redis remis à zéro', async () => {
    vi.useFakeTimers();
    try {
      const queue = fakeQueue();
      const guard = new SchedulerGuard(queue, specs, logger());
      await guard.start();
      queue.schedulers.clear(); // FLUSHALL sans coupure de connexion
      await vi.advanceTimersByTimeAsync(5 * 60_000);
      guard.stop();
      expect([...queue.schedulers].sort()).toEqual(['nightly', 'quotes-sweep']);
      expect(queue.upsertJobScheduler).toHaveBeenCalledTimes(4);
    } finally {
      vi.useRealTimers();
    }
  });

  it('une panne de Redis pendant la vérification est journalisée, sans exception', async () => {
    const queue = fakeQueue();
    queue.getJobScheduler.mockRejectedValue(new Error('Connection is closed.'));
    const log = logger();
    const guard = new SchedulerGuard(queue, specs, log);
    await expect(guard.restoreMissing()).resolves.toEqual([]);
    expect(log.error).toHaveBeenCalled();
  });
});

describe('attachSweepHeartbeat', () => {
  it('écrit une ligne repérable par la métrique à chaque balayage réussi', () => {
    const worker = new EventEmitter();
    const log = logger();
    attachSweepHeartbeat(worker as never, 'quotes', log);
    worker.emit('completed', { name: 'quotes-sweep' });
    expect(log.log).toHaveBeenCalledWith(
      'sweep_completed queue=quotes job=quotes-sweep',
    );
  });
});
