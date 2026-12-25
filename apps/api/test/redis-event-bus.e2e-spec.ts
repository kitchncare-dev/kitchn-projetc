import { type Delivery, RedisEventBus } from '../src/core/events/event-bus.js';

const port = Number(process.env.E2E_REDIS_PORT);

/** Diffusion Redis entre deux instances (ADR 0027). Ignoré sans E2E_REDIS_PORT (Redis local jetable). */
describe.skipIf(!port)('Diffusion Redis (e2e)', () => {
  const options = { host: '127.0.0.1', port, maxRetriesPerRequest: null };
  const delivery: Delivery = {
    to: ['user:a'],
    event: { type: 'request.changed', id: 'x' },
  };

  it('une instance publie, toutes reçoivent ; une coupure prévient puis se répare', async () => {
    const buses = [new RedisEventBus(options), new RedisEventBus(options)];
    const received: Delivery[][] = [[], []];
    const down = vi.fn();
    buses.forEach((bus, i) =>
      bus.subscribe((value) => received[i].push(value), down),
    );
    await vi.waitFor(() =>
      expect(buses.every((bus) => bus.ready())).toBe(true),
    );
    await buses[0].publish([delivery]);
    await vi.waitFor(() => expect(received).toEqual([[delivery], [delivery]]));

    // Coupure des connexions d'écoute, comme un redémarrage de Redis
    const admin = buses[0]['publisher'];
    await admin.call('CLIENT', 'KILL', 'TYPE', 'pubsub');
    await vi.waitFor(() => expect(down).toHaveBeenCalledTimes(2));
    await vi.waitFor(() =>
      expect(buses.every((bus) => bus.ready())).toBe(true),
    );
    await buses[1].publish([delivery]);
    await vi.waitFor(() => expect(received[0]).toHaveLength(2));
    await Promise.all(buses.map((bus) => bus.close()));
  });

  it('Redis absent : la publication rend la main aussitôt, sans erreur', async () => {
    const bus = new RedisEventBus({ ...options, port: 1 });
    bus.subscribe(vi.fn(), vi.fn());
    const start = Date.now();
    await bus.publish([delivery]);
    expect(Date.now() - start).toBeLessThan(500);
    expect(bus.ready()).toBe(false);
    await bus.close();
  });
});
