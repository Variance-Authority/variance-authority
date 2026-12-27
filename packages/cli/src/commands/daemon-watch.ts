/**
 * What tells the daemon that a file moved: the Watchman that already watches the
 * checkout, and otherwise the operating system through `fs.watch`. No server is
 * started and no watch is added.
 */

// compass: variance-authority.reach.source-index

import { watch, writeFileSync, type FSWatcher } from 'node:fs';
import { createConnection, type Socket } from 'node:net';
import { isAbsolute, join, relative, sep } from 'node:path';
import { askedPath, watchmanWatch } from '@variance-authority/sense/source-index';
import { questionsAt } from './daemon.js';

/** Past this many paths in a second, the system may be dropping events. */
const FLOOD = 1_000;
/** The file the daemon writes to learn whether it still hears. */
const EAR = 'ear';

/** Paths that moved, from the watched root, or undefined when the watcher cannot say which. */
export type Moved = (paths: readonly string[] | undefined) => void;

export interface Heard {
  readonly moved: Moved;
  /** Somebody asked, and every change made before the question has been told. Once for each question. */
  readonly asked: (question: string) => void;
}

export interface Watcher {
  readonly by: Source['by'];
  /** Called every second: finds what was missed. `again` when the folder of questions was made anew. */
  beat(again: boolean): void;
  close(): void;
}

/** What tells of the moves themselves. */
interface Source {
  readonly by: 'watchman' | 'fs.watch';
  /** Resolves once every change made before the call has been told. */
  settled(): Promise<void>;
  close(): void;
}

/** Hear the checkout at `root`, and the questions beside `index`. */
export async function watchTree(root: string, index: string, heard: Heard, say: (line: string) => void): Promise<Watcher> {
  const folder = askedPath(index);
  const beside = `${relative(root, folder).split(sep).join('/')}/`;
  // VARIANCE_AUTHORITY_CACHE may keep the index elsewhere, where the watch of the checkout does not reach.
  const outside = beside.startsWith('../') || isAbsolute(beside);
  let source: Source | undefined;
  let ready = false;
  // `fs.watch` on macOS drops events after a flood and never says so: a file
  // written after 20,000 deletions was not heard for 15 s. So a flood leaves the
  // checkout dirty until the daemon hears a file it wrote itself.
  let burst = 0;
  let deaf = false;
  const known = new Set<string>();
  let unheard = new Set<string>();

  const hear = (question: string): void => {
    // One that comes before the watcher is ready is found among the questions once it is.
    if (!ready || known.has(question)) return;
    known.add(question);
    void (source?.settled() ?? Promise.resolve()).then(() => {
      // Two watches of the system tell nothing of each other's order, so the edits before the question are looked for.
      if (deaf || source === undefined || (outside && source.by === 'fs.watch')) heard.moved(undefined);
      heard.asked(question);
    });
  };
  const tell: Moved = (paths) => {
    burst += paths?.length ?? 1;
    if (burst > FLOOD && !outside && source?.by === 'fs.watch') deaf = true;
    if (paths === undefined) return heard.moved(undefined);
    const moved: string[] = [];
    for (const path of paths) {
      if (!path.startsWith(beside)) moved.push(path);
      else if (path.endsWith('.ask')) hear(path.slice(beside.length));
      else if (deaf && path === beside + EAR) { deaf = false; heard.moved(undefined); }
    }
    if (moved.length > 0) heard.moved(moved);
  };
  // The next beat watches again. Until it can, the checkout counts as changed.
  const broken = (): void => { source?.close(); source = undefined; heard.moved(undefined); };

  // Watchman may be told to ignore the cache, so its questions are heard here and `settled` puts the edits first.
  let asked: FSWatcher | undefined;
  const hearAsked = (): void => {
    asked?.close();
    asked = outside || source?.by === 'watchman' ? watch(folder, (_, name) => { if (name?.endsWith('.ask') === true) hear(name); }) : undefined;
    // A question this misses is found by the beat.
    asked?.on('error', () => undefined);
  };
  source = await watchman(root, index, tell, () => {
    say('Watchman is gone; the operating system says what moved from here on');
    broken();
    hearAsked();
  }).catch(() => undefined) ?? watchFiles(root, tell, broken);
  hearAsked();
  ready = true;
  for (const question of questionsAt(index)) hear(question);

  return {
    by: source.by,
    beat: (again) => {
      burst = 0;
      if (source === undefined) {
        try { source = watchFiles(root, tell, broken); } catch { /* The next beat tries again. */ }
        heard.moved(undefined);
      }
      if (again) { hearAsked(); heard.moved(undefined); }
      const now = new Set(questionsAt(index));
      for (const question of known) if (!now.has(question)) known.delete(question);
      // A question that was there a second ago and was never heard: events were lost, and edits with them.
      for (const question of now) if (unheard.has(question) && !known.has(question)) { heard.moved(undefined); hear(question); }
      unheard = now;
      if (deaf) { writeFileSync(join(folder, EAR), ''); heard.moved(undefined); }
    },
    close: () => { source?.close(); asked?.close(); },
  };
}

function watchFiles(root: string, moved: Moved, broken: () => void): Source {
  const watcher = watch(root, { recursive: true }, (_, name) => moved(name === null ? undefined : [name.split(sep).join('/')]));
  watcher.on('error', broken);
  // A question's file arrives through the watcher that carries the edits, in order.
  return { by: 'fs.watch', settled: async () => undefined, close: () => watcher.close() };
}

type Message = Readonly<Record<string, unknown>>;

/** Undefined when no server runs here, or none of its watches holds `root`. */
async function watchman(root: string, index: string, moved: Moved, lost: () => void): Promise<Source | undefined> {
  const watched = await watchmanWatch(root, index);
  if (watched === undefined) return undefined;
  const socket = await connected(watched.socket);
  const replies: { readonly take: (message: Message) => void; readonly drop: (error: Error) => void }[] = [];
  let closed = false;
  let subscribed = false;
  let held = '';
  const ended = (): void => {
    for (const reply of replies.splice(0)) reply.drop(new Error('Watchman closed the connection'));
    if (!closed && subscribed) lost();
    closed = true;
  };
  socket.setEncoding('utf8');
  socket.on('error', ended).on('close', ended).on('data', (text: string) => {
    const lines = (held + text).split('\n');
    held = lines.pop() ?? '';
    for (const line of lines) {
      const message = JSON.parse(line) as Message;
      if (message['subscription'] === undefined) replies.shift()?.take(message);
      else if (message['canceled'] === true) socket.destroy();
      else if (Array.isArray(message['files'])) moved(message['is_fresh_instance'] === true ? undefined : message['files'] as string[]);
    }
  });
  const ask = async (command: readonly unknown[]): Promise<Message> => {
    const reply = await new Promise<Message>((take, drop) => {
      if (closed) return drop(new Error('Watchman closed the connection'));
      replies.push({ take, drop });
      socket.write(`${JSON.stringify(command)}\n`);
    });
    if (reply['error'] !== undefined) throw new Error(String(reply['error']));
    return reply;
  };
  const close = (): void => { closed = true; socket.destroy(); };
  try {
    await ask(['subscribe', watched.watched, 'variance-daemon', {
      since: watched.clock, fields: ['name'], ...(watched.relative === undefined ? {} : { relative_root: watched.relative }),
    }]);
    subscribed = true;
    return {
      by: 'watchman',
      settled: async () => { await ask(['flush-subscriptions', watched.watched, { sync_timeout: 10_000, subscriptions: ['variance-daemon'] }]).catch(() => moved(undefined)); },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

function connected(path: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    socket.once('connect', () => resolve(socket)).once('error', reject);
  });
}
