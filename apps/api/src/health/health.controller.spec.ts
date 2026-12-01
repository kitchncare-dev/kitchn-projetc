import { readFileSync } from 'node:fs';
import { HealthController } from './health.controller.js';

describe('HealthController', () => {
  const controller = new HealthController();

  it('renvoie toujours { status: "OK" }', () => {
    expect(controller.health()).toEqual({ status: 'OK' });
  });

  it('renvoie la version de package.json', () => {
    const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as {
      version: string;
    };
    expect(controller.version()).toEqual({ version });
  });
});
