import { delMany, entries, set } from "idb-keyval";

import { toast } from "@/components/ui/toaster";
import type { Message, SendResult } from "@/lib/messages/types";
import { deviceStores, onPurge } from "@/lib/offline/storage";
import { uploadVideo, type VideoTarget } from "@/lib/video-upload";

// Brouillons et envois de messages (F22), par conversation. Ils vivent hors de l'écran : fermer la messagerie ou changer
// de page n'interrompt pas un envoi et ne perd pas une saisie. Copie sur l'appareil (IndexedDB) : après une fermeture de
// l'onglet, le brouillon revient, et un message interrompu est proposé à « Réessayer ». Jamais renvoyé tout seul : il
// prévient quelqu'un (ADR 0013).

export type MessageFile = { id: string; kind: "photo" | "video"; file: File };

export type MessageDraft = {
  body: string;
  attachment: MessageFile | null;
  /** Vidéo réduite à ses premières secondes : c'est dit avant l'envoi. */
  shortened: boolean;
};

export type PendingMessage = {
  /** Sert aussi de clé d'idempotence : un nouvel essai n'envoie pas deux fois. */
  key: string;
  body: string;
  attachment: MessageFile | null;
  /** Part de la vidéo déjà déposée, de 0 à 1. */
  progress?: number;
  /** Vidéo déposée dont le message n'a pas pu être créé : un nouvel essai ne la renvoie pas. */
  uploadId?: string;
  status: "sending" | "failed";
  error?: string;
};

export type Thread = { draft: MessageDraft; pending: PendingMessage[] };

/** Comment envoyer dans une conversation. */
export type MessageChannel = {
  send: (formData: FormData, key: string) => Promise<SendResult>;
  videoTarget?: VideoTarget;
};

type Listener = { sent: (message: Message) => void; refused: (kind: string) => void };

type StoredFile = Omit<MessageFile, "file">;
type StoredThread = {
  ownerId: string;
  draft: Omit<MessageDraft, "attachment"> & { attachment: StoredFile | null };
  pending: (Pick<PendingMessage, "key" | "body" | "uploadId"> & { attachment: StoredFile | null })[];
};

const THREAD = "thread:";
const FILE = "file:";
const NO_DRAFT: MessageDraft = { body: "", attachment: null, shortened: false };
const EMPTY: Thread = { draft: NO_DRAFT, pending: [] };

let threads = new Map<string, Thread>();
let owner: string | null = null;
/** Fichiers déjà écrits sur l'appareil, par conversation. */
let written = new Map<string, Set<string>>();
/** Écritures l'une après l'autre : la dernière saisie l'emporte. */
let writing: Promise<unknown> = Promise.resolve();
const observers = new Set<() => void>();
const listeners = new Map<string, Listener>();

const isEmpty = (thread: Thread) =>
  !thread.pending.length && !thread.draft.body && !thread.draft.attachment;

const filesOf = (thread: Thread) =>
  [thread.draft.attachment, ...thread.pending.map((message) => message.attachment)].filter((file) => file !== null);

const withoutFile = (attachment: MessageFile | null): StoredFile | null =>
  attachment && { id: attachment.id, kind: attachment.kind };

function publish() {
  for (const observer of observers) observer();
}

export const messageThreads = {
  subscribe(observer: () => void) {
    observers.add(observer);
    return () => {
      observers.delete(observer);
    };
  },
  get: (href: string): Thread => threads.get(href) ?? EMPTY,
  getServer: (): Thread => EMPTY,
};

/** Ce qui attend dans une conversation, à dire sans l'ouvrir. */
export function threadNotice(thread: Thread): string | null {
  const failures = thread.pending.filter((message) => message.status === "failed").length;
  if (failures) return failures === 1 ? "1 message non envoyé" : `${failures} messages non envoyés`;
  if (thread.pending.length) return "Envoi en cours…";
  return thread.draft.body.trim() || thread.draft.attachment ? "Brouillon" : null;
}

/** Garde la conversation sur l'appareil. Stockage plein ou refusé : elle reste en mémoire. */
function save(href: string) {
  const ownerId = owner;
  if (ownerId === null) return;
  writing = writing
    .then(async () => {
      if (owner !== ownerId) return;
      const thread = messageThreads.get(href);
      const store = deviceStores().messages;
      const files = filesOf(thread);
      const before = written.get(href) ?? new Set<string>();
      for (const { id, file } of files) if (!before.has(id)) await set(FILE + id, file, store);
      const stored: StoredThread = {
        ownerId,
        draft: { ...thread.draft, attachment: withoutFile(thread.draft.attachment) },
        pending: thread.pending.map(({ key, body, uploadId, attachment }) => ({
          key,
          body,
          uploadId,
          attachment: withoutFile(attachment),
        })),
      };
      if (!isEmpty(thread)) await set(THREAD + href, stored, store);
      const kept = new Set(files.map(({ id }) => id));
      const stale = [...before].filter((id) => !kept.has(id)).map((id) => FILE + id);
      if (isEmpty(thread)) stale.push(THREAD + href);
      if (stale.length) await delMany(stale, store);
      written.set(href, kept);
    })
    .catch(() => undefined);
}

function change(href: string, next: Thread, { keep = true } = {}) {
  if (isEmpty(next)) threads.delete(href);
  else threads.set(href, next);
  warnBeforeLeaving();
  publish();
  if (keep) save(href);
}

function update(href: string, key: string, values: Partial<PendingMessage>, options?: { keep: boolean }) {
  const thread = messageThreads.get(href);
  // Déconnexion pendant l'envoi : ce message n'est plus à personne
  if (!thread.pending.some((message) => message.key === key)) return;
  change(
    href,
    { ...thread, pending: thread.pending.map((message) => (message.key === key ? { ...message, ...values } : message)) },
    options,
  );
}

/** Fermer l'onglet, lui, arrête l'envoi : le navigateur demande de confirmer. */
function warnBeforeLeaving() {
  const sending = [...threads.values()].some((thread) => thread.pending.some(({ status }) => status === "sending"));
  if (sending) window.addEventListener("beforeunload", confirmLeaving);
  else window.removeEventListener("beforeunload", confirmLeaving);
}
const confirmLeaving = (event: BeforeUnloadEvent) => event.preventDefault();

/** À l'ouverture du site : retrouve ce que cette personne avait laissé. */
export async function loadMessages(ownerId: string) {
  if (owner === ownerId) return;
  if (owner !== null) forget();
  const stored = await entries<string, StoredThread | File>(deviceStores().messages);
  const files = new Map(stored.flatMap(([key, value]) => (value instanceof File ? [[key, value] as const] : [])));
  const restore = (attachment: StoredFile | null): MessageFile | null => {
    const file = attachment && files.get(FILE + attachment.id);
    return file ? { ...attachment, file } : null;
  };
  const typed = [...threads.keys()];
  for (const [key, value] of stored) {
    if (value instanceof File || value.ownerId !== ownerId) continue;
    const href = key.slice(THREAD.length);
    const thread: Thread = {
      draft: { ...value.draft, attachment: restore(value.draft.attachment) },
      pending: value.pending.map((message) => ({
        ...message,
        attachment: restore(message.attachment),
        status: "failed",
        error: "envoi interrompu. Réessayer n'envoie jamais deux fois.",
      })),
    };
    written.set(href, new Set(filesOf(thread).map(({ id }) => id)));
    // Saisie commencée pendant la lecture : elle l'emporte sur le brouillon gardé
    const current = threads.get(href);
    threads.set(href, current ? { draft: current.draft, pending: [...thread.pending, ...current.pending] } : thread);
  }
  owner = ownerId;
  for (const href of typed) save(href);
  publish();
}

function forget() {
  threads = new Map();
  written = new Map();
  owner = null;
  warnBeforeLeaving();
  publish();
}
onPurge(forget);

/** La page de suivi affiche cette conversation : elle reçoit les messages confirmés. */
export function listenToThread(href: string, listener: Listener) {
  listeners.set(href, listener);
  return () => {
    if (listeners.get(href) === listener) listeners.delete(href);
  };
}

export function editDraft(href: string, values: Partial<MessageDraft>) {
  const thread = messageThreads.get(href);
  change(href, { ...thread, draft: { ...thread.draft, ...values } });
}

/** Le brouillon devient un message en cours d'envoi. */
export function sendDraft(href: string, channel: MessageChannel) {
  const { draft, pending } = messageThreads.get(href);
  const message: PendingMessage = {
    key: crypto.randomUUID(),
    body: draft.body.trim(),
    attachment: draft.attachment,
    status: "sending",
  };
  change(href, { draft: NO_DRAFT, pending: [...pending, message] });
  void deliver(href, message, channel);
}

export function retryMessage(href: string, key: string, channel: MessageChannel) {
  const message = messageThreads.get(href).pending.find((item) => item.key === key);
  if (!message || message.status === "sending") return;
  update(href, key, { status: "sending", progress: 0, error: undefined });
  void deliver(href, message, channel);
}

export function discardMessage(href: string, key: string) {
  const thread = messageThreads.get(href);
  change(href, { ...thread, pending: thread.pending.filter((message) => message.key !== key) });
}

async function deliver(href: string, message: PendingMessage, channel: MessageChannel) {
  const result = await transmit(href, message, channel).catch(
    (): SendResult => ({
      ok: false,
      kind: "unavailable",
      message: "Le message n'est pas parti. Vérifiez la connexion, puis réessayez.",
    }),
  );
  const listener = listeners.get(href);
  if (result.ok) {
    discardMessage(href, message.key);
    listener?.sent(result.message);
    return;
  }
  // Refus définitif : la vidéo déposée ne sert plus, le prochain essai la renvoie
  const final = result.kind === "conflict" || result.kind === "rejected";
  update(href, message.key, { status: "failed", error: result.message, ...(final ? { uploadId: undefined } : {}) });
  if (listener) listener.refused(result.kind);
  else if (owner !== null)
    toast({ tone: "error", sticky: true, title: "Message non envoyé", description: result.message });
}

async function transmit(
  href: string,
  { key, body, attachment, uploadId }: PendingMessage,
  { send, videoTarget }: MessageChannel,
): Promise<SendResult> {
  if (attachment?.kind === "video" && videoTarget) {
    const uploaded = await uploadVideo<Message>(videoTarget, attachment.file, {
      body,
      key,
      uploadId,
      onDeposited: (id) => update(href, key, { uploadId: id }),
      onProgress: (progress) => update(href, key, { progress }, { keep: false }),
    });
    return uploaded.ok ? { ok: true, message: uploaded.result } : uploaded;
  }
  const form = new FormData();
  if (body) form.set("body", body);
  if (attachment) form.set("file", attachment.file, attachment.file.name);
  return send(form, key);
}
