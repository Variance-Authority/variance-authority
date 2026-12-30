/// <depends path="../bin.ts" />
/// <depends path="./daemon-run.ts" />
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const bin = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));

const native = fileURLToPath(new URL('../../dist/variance', import.meta.url));

let root: string;
let sockets: string;
let server: Server;
let daemon: ChildProcess | undefined;
let said = '';
const open = new Set<Socket>();
/** What this Watchman answers: the checkout's own configuration, and every file written since its clock said `at`. */
let config: object;
let written: { readonly at: number; readonly file: string }[];

/** As much of Watchman's query language as the daemon speaks, over the names of files. */
type Expression = readonly [string, ...unknown[]];
const matches = (expression: Expression | undefined, file: string): boolean => {
  if (expression === undefined) return true;
  const [term, ...of] = expression;
  if (term === 'allof') return (of as Expression[]).every((each) => matches(each, file));
  if (term === 'not') return !matches(of[0] as Expression, file);
  if (term === 'type') return of[0] === 'f';
  if (term === 'name') return [of[0]].flat().includes(file);
  if (term === 'dirname') return file.startsWith(`${String(of[0])}/`);
  throw new Error(`no such term here: ${term}`);
};

/** What a runner's tree holds that `HEAD` does not, where the daemon named the files to put in it. */
const confirmed = async (): Promise<readonly string[]> => {
  const { selectionTree } = await import('@variance-authority/sense/record-location');
  const taken = await selectionTree(root, false);
  if (!('tree' in taken)) throw new Error('no tree');
  try {
    expect(taken).toHaveProperty('confirmed', true);
    const diff = spawnSync('git', ['diff', '--name-status', '--no-renames', 'HEAD', taken.tree], { cwd: root, env: { ...process.env, ...taken.env }, encoding: 'utf8' });
    expect(diff.status).toBe(0);
    return diff.stdout.split('\n').filter(Boolean);
  } finally {
    taken.close();
  }
};

beforeEach(async () => {
  if (process.platform === 'win32') return;
  said = '';
  config = {};
  written = [];
  root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-watched-')));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(root, 'node_modules/.cache/variance-authority'));
  writeFileSync(join(root, 'package.json'), '{"name":"shop","private":true,"exports":"./price.ts"}');
  writeFileSync(join(root, '.gitignore'), 'node_modules\n');
  expect(spawnSync('git', ['init', '-q'], { cwd: root }).status).toBe(0);
  // Short, since a socket's path is held to about a hundred characters.
  sockets = mkdtempSync('/tmp/va-');
  server = createServer((socket) => {
    open.add(socket);
    socket.on('error', () => undefined).on('close', () => open.delete(socket));
    createInterface({ input: socket }).on('line', (line) => {
      const [command, , asked] = JSON.parse(line) as [string, string, { since?: string; expression?: Expression } | undefined];
      const clock = `c:1:${written.length}`;
      const since = Number(asked?.since?.split(':')[2] ?? 0);
      const answers: Record<string, object> = {
        'watch-list': { roots: [root] },
        'get-config': { config },
        clock: { clock },
        query: { clock, is_fresh_instance: false, files: written.filter(({ at, file }) => at > since && matches(asked?.expression, file)).map(({ file }) => file) },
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
  vi.unstubAllEnvs();
  for (const socket of open) socket.destroy();
  server?.close();
  for (const folder of [root, sockets]) if (folder !== undefined) rmSync(folder, { recursive: true, force: true });
});

const env = (): NodeJS.ProcessEnv => ({ ...process.env, WATCHMAN_SOCK: join(sockets, 'w') });
const started = async (cwd = root): Promise<void> => {
  daemon = spawn(process.execPath, [bin, 'daemon'], { cwd, env: env() });
  for (const stream of [daemon.stdout!, daemon.stderr!]) stream.setEncoding('utf8').on('data', (text: string) => { said += text; });
  await vi.waitFor(() => expect(said).toContain('update 1: done'), { timeout: 30_000 });
};
/** The server here runs in this process, so the question must not block it. */
const symbol = async (name: string, cwd = root): Promise<string> => {
  const asked = spawn(native, ['ask', 'symbol', '--name', name], { cwd, env: env() });
  let answer = '';
  for (const stream of [asked.stdout, asked.stderr]) stream.setEncoding('utf8').on('data', (text: string) => { answer += text; });
  await new Promise((resolve) => { asked.once('close', resolve); });
  return answer;
};
const write = (file: string, text: string): void => {
  writeFileSync(join(root, file), text);
  written.push({ at: written.length + 1, file });
};

it.skipIf(process.platform === 'win32')('a question sees an edit Watchman names', async () => {
  await started();
  expect(said).toContain('Watchman says what moved');
  write('price.ts', 'export const price = 1;\n');
  expect(await symbol('price')).toContain('price.ts');
}, 90_000);

it.skipIf(process.platform === 'win32')('what an update writes beside the index is no edit, though Watchman sees it', async () => {
  const { watchmanMoved, watchmanSettled } = await import('@variance-authority/sense/source-index');
  vi.stubEnv('WATCHMAN_SOCK', join(sockets, 'w'));
  const index = join(root, 'node_modules/.cache/variance-authority/index.bin');
  const since = (await watchmanMoved(root, index, undefined))!.clock;
  written.push({ at: 1, file: 'node_modules/.cache/variance-authority/index.new' });
  write('price.ts', 'export const price = 1;\n');
  for (const moved of [watchmanMoved, watchmanSettled]) expect((await moved(root, index, since))?.files).toEqual(['price.ts']);
}, 90_000);

it.skipIf(process.platform === 'win32')('a daemon finds the Watchman that a sandboxed command was not let ask for', async () => {
  const { watchmanMoved } = await import('@variance-authority/sense/source-index');
  const outside = join(sockets, 'outside');
  writeFileSync(join(sockets, 'watchman'), `#!/bin/sh\n[ -e ${outside} ] && echo '{"unix_domain":"${join(sockets, 'w')}"}'\n`, { mode: 0o755 });
  vi.stubEnv('WATCHMAN_SOCK', undefined);
  vi.stubEnv('PATH', `${sockets}:${process.env['PATH']}`);
  const index = join(root, 'index.bin');
  expect(await watchmanMoved(root, index, undefined)).toBeUndefined();
  writeFileSync(outside, '');
  expect(await watchmanMoved(root, index, undefined)).toMatchObject({ clock: 'c:1:0' });
}, 90_000);

it.skipIf(process.platform === 'win32')('leaves a Watchman told to ignore a folder alone, since it would not name an edit there', async () => {
  config = { ignore_dirs: ['build'] };
  await started();
  expect(said).not.toContain('Watchman says what moved');
}, 90_000);

it.skipIf(process.platform === 'win32')('a question sees an edit in a folder Watchman takes for version control and never reports', async () => {
  config = { ignore_vcs: ['.git', 'build'] };
  await started();
  mkdirSync(join(root, 'build'));
  // Not told to the server here, as Watchman would not name it.
  writeFileSync(join(root, 'build/price.ts'), 'export const price = 1;\n');
  expect(await symbol('price')).toContain('build/price.ts');
}, 90_000);

it.skipIf(process.platform === 'win32')('a question sees an edit made once Watchman is gone', async () => {
  await started();
  server.close();
  for (const socket of open) socket.destroy();
  await vi.waitFor(() => expect(said).toContain('Watchman is gone'), { timeout: 10_000 });
  writeFileSync(join(root, 'price.ts'), 'export const price = 1;\n');
  expect(await symbol('price')).toContain('price.ts');
}, 90_000);

it.skipIf(process.platform === 'win32')('a question asked in one package of a repository sees an edit in the package beside it', async () => {
  const app = join(root, 'packages/app');
  const lib = join(root, 'packages/lib');
  for (const folder of [app, lib, join(root, 'node_modules')]) mkdirSync(folder, { recursive: true });
  writeFileSync(join(root, 'package.json'), '{"name":"shop","private":true,"workspaces":["packages/*"]}');
  writeFileSync(join(lib, 'package.json'), '{"name":"lib","version":"1.0.0","main":"index.ts"}');
  writeFileSync(join(lib, 'index.ts'), 'export const tax = 1;\n');
  writeFileSync(join(app, 'package.json'), '{"name":"app","version":"1.0.0","main":"index.ts","dependencies":{"lib":"*"}}');
  writeFileSync(join(app, 'index.ts'), 'export const total = 1;\n');
  symlinkSync('../packages/lib', join(root, 'node_modules/lib'));
  expect(spawnSync('git', ['add', '-A'], { cwd: root }).status).toBe(0);
  await started(app);
  expect(await symbol('tax', app)).toContain('packages/lib/index.ts');
  // Watchman is asked about the package alone, and names nothing beside it.
  writeFileSync(join(lib, 'index.ts'), 'export const tax = 1;\nexport const levy = 2;\n');
  expect(await symbol('levy', app)).toContain('packages/lib/index.ts');
}, 90_000);

it.skipIf(process.platform === 'win32')('answers a runner with initial edits, new files and removals, then forgets reverted edits', async () => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(sockets, 'cache'));
  const trace = join(sockets, 'trace');
  vi.stubEnv('GIT_TRACE2_EVENT', trace);
  const { selectionTree } = await import('@variance-authority/sense/record-location');
  writeFileSync(join(root, '.gitattributes'), '*.ts text eol=lf\n');
  writeFileSync(join(root, 'old.ts'), 'export const old = 1;\n');
  expect(spawnSync('git', ['add', '-A'], { cwd: root }).status).toBe(0);
  expect(spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base'], { cwd: root }).status).toBe(0);
  writeFileSync(join(root, 'old.ts'), 'export const old = 2;\n');
  await started();
  expect(await confirmed()).toEqual(['M\told.ts']);
  write('old.ts', 'export const old = 1;\n');
  mkdirSync(join(root, 'out'));
  write('out/.gitignore', 'ignored');
  write('out/ignored', '');
  write('data [1].json', '{}');
  expect(await confirmed()).toEqual(['A\tdata [1].json', 'A\tout/.gitignore']);
  rmSync(join(root, 'old.ts'));
  written.push({ at: written.length + 1, file: 'old.ts' });
  expect(await confirmed()).toEqual(['A\tdata [1].json', 'D\told.ts', 'A\tout/.gitignore']);
  write('line.ts', 'export const line = 1;\r\n');
  const named = await selectionTree(root, false);
  const full = await selectionTree(root, true);
  try {
    expect(named).toHaveProperty('confirmed', true);
    expect(named).toHaveProperty('note', 'the daemon checked the changed paths');
    expect(full).toHaveProperty('confirmed', false);
    expect(full).not.toHaveProperty('note');
    expect(full).toHaveProperty('tree', 'tree' in named && named.tree);
  } finally {
    if ('tree' in named) named.close();
    if ('tree' in full) full.close();
  }
  const calls = readFileSync(trace, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { argv?: string[] });
  expect(calls.filter(({ argv }) => argv?.includes('status') && !argv.includes('--'))).toHaveLength(1);
  write('price.ts', 'export const price = 1;');
  expect(await confirmed()).toContain('A\tprice.ts');
  expect(await symbol('price')).toContain('price.ts');
  if (process.getuid?.() === 0) return;
  write('blocked.txt', 'private');
  chmodSync(join(root, 'blocked.txt'), 0);
  const partial = await selectionTree(root, false);
  try {
    expect(partial).toHaveProperty('beside', expect.stringContaining('blocked.txt'));
    expect(partial).toHaveProperty('confirmed', false);
    expect(partial).not.toHaveProperty('note');
    if ('tree' in partial) {
      expect(spawnSync('git', ['show', partial.tree + ':price.ts'], { cwd: root, env: { ...process.env, ...partial.env }, encoding: 'utf8' }).stdout).toBe('export const price = 1;');
    }
  } finally {
    if ('tree' in partial) partial.close();
  }
}, 90_000);

it.skipIf(process.platform === 'win32')('a runner waits for no update of what git ignores or a test runner caches', async () => {
  const { selectionTree } = await import('@variance-authority/sense/record-location');
  const select = async (): Promise<void> => {
    const tree = await selectionTree(root, false);
    if ('tree' in tree) tree.close();
    expect(tree).toHaveProperty('confirmed', true);
  };
  const updates = (): number => said.split('\n').filter((line) => line.startsWith('update ')).length;
  for (const folder of ['out', 'node_modules/.vite']) mkdirSync(join(root, folder), { recursive: true });
  writeFileSync(join(root, '.gitignore'), 'node_modules\nout\n');
  writeFileSync(join(root, 'price.ts'), 'export const price = 1;\n');
  expect(spawnSync('git', ['add', '-A'], { cwd: root }).status).toBe(0);
  expect(spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base'], { cwd: root }).status).toBe(0);
  await started();
  await select();
  const before = updates();
  for (const file of ['out/report.js', 'node_modules/.vite/results.js']) write(file, 'export {};\n');
  await select();
  const ended = new Promise((resolve) => { daemon!.once('close', resolve); });
  daemon!.kill();
  // The daemon's whole output is read by then.
  await ended;
  expect(updates()).toBe(before);
}, 90_000);

it.skipIf(process.platform === 'win32')('a runner told of an edit that nobody heard reads an index that has it', async () => {
  const { selectionTree } = await import('@variance-authority/sense/record-location');
  writeFileSync(join(root, 'price.ts'), 'export const price = 1;\n');
  expect(spawnSync('git', ['add', '-A'], { cwd: root }).status).toBe(0);
  expect(spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base'], { cwd: root }).status).toBe(0);
  await started();
  for (const name of ['amount', 'total']) {
    writeFileSync(join(root, 'price.ts'), `export const ${name} = 1;\n`);
    const captured = await selectionTree(root, false);
    if (!('tree' in captured)) throw new Error('no tree');
    captured.close();
    expect(captured).toHaveProperty('confirmed', true);
    expect(await symbol(name)).toContain('price.ts');
  }
}, 90_000);

it.skipIf(process.platform === 'win32')('a runner is told of an edit that nobody heard, as of a file written through a memory map', async () => {
  const { selectionTree } = await import('@variance-authority/sense/record-location');
  writeFileSync(join(root, 'price.ts'), 'export const price = 1;\n');
  expect(spawnSync('git', ['add', '-A'], { cwd: root }).status).toBe(0);
  expect(spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org', 'commit', '-qm', 'base'], { cwd: root }).status).toBe(0);
  await started();
  expect(await confirmed()).toEqual([]);
  for (const text of ['export const price = 22;\n', 'export const price = 333;\n']) {
    writeFileSync(join(root, 'price.ts'), text);
    const captured = await selectionTree(root, false);
    if (!('tree' in captured)) throw new Error('no tree');
    try {
      expect(captured).toHaveProperty('confirmed', true);
      expect(spawnSync('git', ['show', `${captured.tree}:price.ts`], { cwd: root, env: { ...process.env, ...captured.env }, encoding: 'utf8' }).stdout).toBe(text);
    } finally {
      captured.close();
    }
  }
}, 90_000);
