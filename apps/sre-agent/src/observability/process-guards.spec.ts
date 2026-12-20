import { EventEmitter } from 'node:events';

import { MemoryLogger } from './logger.js';
import { installProcessGuards } from './process-guards.js';

describe('installProcessGuards', () => {
  it('journalise une promesse rejetée sans gestionnaire au lieu d\u2019arrêter le service', () => {
    const fakeProcess = new EventEmitter() as unknown as NodeJS.Process;
    const logger = new MemoryLogger();
    installProcessGuards(logger, fakeProcess);

    fakeProcess.emit('unhandledRejection', new Error('Could not load the default credentials.'), Promise.resolve());

    expect(logger.entries).toEqual([
      {
        severity: 'ERROR',
        event: 'unhandled_rejection',
        fields: { error: 'Could not load the default credentials.' },
      },
    ]);
  });
});
