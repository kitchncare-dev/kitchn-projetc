import net from 'node:net';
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

  it('connexion ouverte mais muette : détectée, remplacée, rien de perdu', async () => {
    // Relais qui peut se taire sans fermer, comme une connexion perdue pendant le gel d'une instance
    let muted = false;
    const relay = net.createServer((socket) => {
      const silent = () => muted && old.has(socket);
      const target = net.connect(port, '127.0.0.1');
      sockets.push(socket);
      socket.on('data', (data) => silent() || target.write(data));
      target.on('data', (data) => silent() || socket.write(data));
      for (const s of [socket, target]) s.on('error', () => undefined);
      socket.on('close', () => target.destroy());
    });
    const sockets: net.Socket[] = [];
    const old = new Set<net.Socket>();
    await new Promise<void>((done) => relay.listen(0, '127.0.0.1', done));
    const bus = new RedisEventBus({
      ...options,
      port: (relay.address() as net.AddressInfo).port,
    });
    const received: Delivery[] = [];
    bus.subscribe((value) => received.push(value), vi.fn());
    expect(await bus.whenReady()).toBe(true);
    await vi.waitFor(() => expect(bus['publisher'].status).toBe('ready'));

    sockets.forEach((socket) => old.add(socket));
    muted = true;
    bus['heardAt'] = 0;
    expect(await bus.whenReady()).toBe(true);
    await bus.publish([delivery]);
    await vi.waitFor(() => expect(received).toEqual([delivery]), 4_000);
    await bus.close();
    relay.close();
  }, 15_000);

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
