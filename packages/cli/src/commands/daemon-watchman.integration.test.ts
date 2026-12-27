/// <depends path="../bin.ts" />
/// <depends path="./daemon-run.ts" />
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const bin = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

let root: string;
let sockets: string;
let server: Server;
let daemon: ChildProcess | undefined;
let said = '';
const open = new Set<Socket>();

beforeEach(async () => {
  if (process.platform === 'win32') return;
  root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-watched-')));
  writeFileSync(join(root, 'package.json'), '{"name":"shop","private":true}');
  expect(spawnSync('git', ['init', '-q'], { cwd: root }).status).toBe(0);
  // Short, since a socket's path is held to about a hundred characters.
  sockets = mkdtempSync('/tmp/va-');
  // A Watchman that watches this checkout and has nothing to report.
  server = createServer((socket) => {
    open.add(socket);
    socket.on('error', () => undefined).on('close', () => open.delete(socket));
    createInterface({ input: socket }).on('line', (line) => {
      const [command] = JSON.parse(line) as [string];
      const answers: Record<string, object> = {
        'watch-list': { roots: [root] }, 'get-config': { config: {} }, clock: { clock: 'c:1:1' }, subscribe: { subscribe: 'variance-daemon' }, 'flush-subscriptions': {},
      };
      socket.write(`${JSON.stringify(answers[command] ?? { error: 'not here' })}\n`);
    });
  });
  await new Promise<void>((resolve) => { server.listen(join(sockets, 'w'), resolve); });
});

afterEach(async () => {
  if (daemon !== undefined && daemon.exitCode === null && daemon.signalCode === null) {
    const ended = new Promise((resolve) => { daemon!.once('exit', resolve); });
    daemon.kill('SIGKILL');
    await ended;
  }
  for (const socket of open) socket.destroy();
  server.close();
  for (const folder of [root, sockets]) rmSync(folder, { recursive: true, force: true });
});

it.skipIf(process.platform === 'win32')('hears edits from the operating system, and says so, once Watchman is gone', async () => {
  daemon = spawn(process.execPath, [bin, 'daemon'], { cwd: root, env: { ...process.env, WATCHMAN_SOCK: join(sockets, 'w') } });
  for (const stream of [daemon.stdout!, daemon.stderr!]) stream.setEncoding('utf8').on('data', (text: string) => { said += text; });
  await vi.waitFor(() => expect(said).toContain('update 1: done'), { timeout: 30_000 });
  expect(said).toContain('Watchman says what moved');

  server.close();
  for (const socket of open) socket.destroy();
  await vi.waitFor(() => expect(said).toContain('Watchman is gone'), { timeout: 10_000 });

  const updates = (): number => said.split('\n').filter((line) => line.startsWith('update ')).length;
  // Whatever the change of watcher itself asked for is made first; the edit is what is left to hear.
  let last = -1;
  await vi.waitFor(() => { const now = updates(); const quiet = now === last; last = now; expect(quiet).toBe(true); }, { timeout: 20_000, interval: 3_000 });
  writeFileSync(join(root, 'price.ts'), 'export const price = 1;\n');
  await vi.waitFor(() => expect(updates()).toBeGreaterThan(last), { timeout: 20_000 });
}, 90_000);
