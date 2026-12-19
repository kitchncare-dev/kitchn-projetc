import type { MailOutbox } from './mail-outbox.js';
import { BullMqMailQueue } from './mail-queue.js';

const message = {
  to: 'a@b.fr',
  subject: 's',
  text: 't',
  html: 'h',
  category: 'password_reset',
};

function makeQueue(create = vi.fn().mockResolvedValue('row-1')) {
  const outbox = { create } as unknown as MailOutbox;
  // Connexion paresseuse : aucune connexion à Redis dans ce test (add est remplacé)
  const mailQueue = new BullMqMailQueue(
    {
      host: '127.0.0.1',
      port: 1,
      lazyConnect: true,
      maxRetriesPerRequest: null,
    },
    outbox,
  );
  return { mailQueue, create };
}

describe('BullMqMailQueue', () => {
  it('écrit l’e-mail en base puis dépose seulement son identifiant', async () => {
    const { mailQueue, create } = makeQueue();
    const add = vi.spyOn(mailQueue.queue, 'add').mockResolvedValue({} as never);
    await mailQueue.enqueue(message);
    expect(create).toHaveBeenCalledWith(message);
    expect(add).toHaveBeenCalledWith(
      'password_reset',
      { outboxId: 'row-1' },
      { jobId: 'row-1' },
    );
  });

  it('Redis injoignable : l’e-mail reste en base, la requête n’échoue pas', async () => {
    const { mailQueue } = makeQueue();
    vi.spyOn(mailQueue.queue, 'add').mockRejectedValue(
      new Error('ECONNREFUSED'),
    );
    vi.spyOn(mailQueue['logger'], 'warn').mockImplementation(() => undefined);
    await expect(mailQueue.enqueue(message)).resolves.toBeUndefined();
  });

  it('base injoignable : l’erreur remonte (pas de perte silencieuse)', async () => {
    const { mailQueue } = makeQueue(vi.fn().mockRejectedValue(new Error('db')));
    const add = vi.spyOn(mailQueue.queue, 'add');
    await expect(mailQueue.enqueue(message)).rejects.toThrow('db');
    expect(add).not.toHaveBeenCalled();
  });

  it('remet en file avec un nouvel identifiant de tâche', async () => {
    const { mailQueue } = makeQueue();
    const add = vi.spyOn(mailQueue.queue, 'add').mockResolvedValue({} as never);
    expect(await mailQueue.requeue(['a', 'b'], 1000)).toBe(2);
    expect(add).toHaveBeenCalledWith(
      'outbox-retry',
      { outboxId: 'a' },
      { jobId: 'a-r1000' },
    );
  });
});
