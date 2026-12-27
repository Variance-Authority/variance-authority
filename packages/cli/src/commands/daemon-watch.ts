/**
 * What tells the daemon that a file moved: the Watchman that already watches the
 * checkout, and otherwise the operating system through `fs.watch`. No server is
 * started and no watch is added.
 */

// compass: variance-authority.reach.source-index

import { execFileSync } from 'node:child_process';
import { watch } from 'node:fs';
import { createConnection, type Socket } from 'node:net';
import { sep } from 'node:path';

/** Paths that moved, from the watched root, or undefined when the watcher cannot say which. */
export type Moved = (paths: readonly string[] | undefined) => void;

export interface Watcher {
  readonly by: 'watchman' | 'fs.watch';
  /** Resolves once every change made before the call has been told. */
  settled(): Promise<void>;
  close(): void;
}

export async function watchTree(root: string, moved: Moved): Promise<Watcher> {
  return await watchman(root, moved).catch(() => undefined) ?? watchFiles(root, moved);
}

function watchFiles(root: string, moved: Moved): Watcher {
  const watcher = watch(root, { recursive: true }, (_, name) => moved(name === null ? undefined : [name.split(sep).join('/')]));
  watcher.on('error', () => moved(undefined));
  // A question's file arrives through the watcher that carries the edits, in order.
  return { by: 'fs.watch', settled: async () => undefined, close: () => watcher.close() };
}

type Message = Readonly<Record<string, unknown>>;

/** Undefined when no server runs here, or none of its watches holds `root`. */
async function watchman(root: string, moved: Moved): Promise<Watcher | undefined> {
  const socket = await connected(socketPath());
  const replies: { readonly take: (message: Message) => void; readonly drop: (error: Error) => void }[] = [];
  let closed = false;
  let held = '';
  const ended = (): void => {
    for (const reply of replies.splice(0)) reply.drop(new Error('Watchman closed the connection'));
    if (!closed) moved(undefined);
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
    const { roots } = await ask(['watch-list']) as { roots: readonly string[] };
    const watched = roots.filter((each) => root === each || root.startsWith(`${each}/`)).sort((a, b) => b.length - a.length)[0];
    if (watched === undefined) { close(); return undefined; }
    const { clock } = await ask(['clock', watched, { sync_timeout: 10_000 }]);
    await ask(['subscribe', watched, 'variance-daemon', {
      since: clock, fields: ['name'], ...(watched === root ? {} : { relative_root: root.slice(watched.length + 1) }),
    }]);
    return {
      by: 'watchman',
      settled: async () => { await ask(['flush-subscriptions', watched, { sync_timeout: 10_000, subscriptions: ['variance-daemon'] }]).catch(() => moved(undefined)); },
      close,
    };
  } catch (error) {
    close();
    throw error;
  }
}

function socketPath(): string {
  const said = process.env['WATCHMAN_SOCK'];
  if (said !== undefined && said !== '') return said;
  const answer = execFileSync('watchman', ['--no-spawn', '--no-pretty', 'get-sockname'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 5_000 });
  return String((JSON.parse(answer) as Message)['sockname']);
}

function connected(path: string): Promise<Socket> {
  return new Promise((resolve, reject) => {
    const socket = createConnection(path);
    socket.once('connect', () => resolve(socket)).once('error', reject);
  });
}
