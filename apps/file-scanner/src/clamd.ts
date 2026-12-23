import { createConnection } from 'node:net';

export type Verdict = { status: 'CLEAN' } | { status: 'INFECTED'; signature: string };

const CHUNK = 64 * 1024;

/** Client du démon ClamAV, par sa prise locale (protocole « z » : commandes et réponses terminées par un zéro). */
export class Clamd {
  constructor(
    private readonly socketPath: string,
    private readonly timeoutMs = 150_000,
  ) {}

  async ping(): Promise<boolean> {
    return (await this.send('zPING\0').catch(() => '')) === 'PONG';
  }

  /** Recharge les signatures du disque ; clamd répond tout de suite et fait attendre les analyses suivantes. */
  async reload(): Promise<void> {
    const answer = await this.send('zRELOAD\0');
    if (answer !== 'RELOADING') throw new Error(`Rechargement refusé : ${answer}`);
  }

  async scan(data: Buffer): Promise<Verdict> {
    const parts: Buffer[] = [];
    for (let start = 0; start < data.length; start += CHUNK) {
      const chunk = data.subarray(start, start + CHUNK);
      const size = Buffer.alloc(4);
      size.writeUInt32BE(chunk.length);
      parts.push(size, chunk);
    }
    parts.push(Buffer.alloc(4));
    return parseAnswer(await this.send('zINSTREAM\0', Buffer.concat(parts)));
  }

  private send(command: string, payload?: Buffer): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = createConnection(this.socketPath);
      const chunks: Buffer[] = [];
      socket.setTimeout(this.timeoutMs, () => socket.destroy(new Error('ClamAV ne répond pas')));
      socket.on('connect', () => {
        socket.write(command);
        if (payload) socket.write(payload);
      });
      socket.on('data', (chunk: Buffer) => chunks.push(chunk));
      socket.on('error', reject);
      socket.on('close', () => resolve(Buffer.concat(chunks).toString('utf8').replace(/\0.*$/s, '')));
    });
  }
}

/**
 * Seule la réponse exacte « stream: OK » vaut « sain ». Une limite dépassée (fichier trop imbriqué, analyse trop
 * longue) n'est ni saine ni infectée : c'est une erreur, le fichier reste en attente.
 */
export function parseAnswer(answer: string): Verdict {
  if (answer === 'stream: OK') return { status: 'CLEAN' };
  const found = /^stream: (.+) FOUND$/.exec(answer)?.[1];
  if (found && !found.startsWith('Heuristics.Limits.Exceeded')) return { status: 'INFECTED', signature: found };
  throw new Error(`Analyse non aboutie : ${answer.slice(0, 200) || 'aucune réponse'}`);
}
