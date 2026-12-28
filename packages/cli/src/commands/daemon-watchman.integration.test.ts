/// <depends path="../bin.ts" />
/// <depends path="./daemon-run.ts" />
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { landRun } from '@variance-authority/sense/landing';
import { readAgentDiff, sourceIndexPath } from '@variance-authority/sense/source-index';
import { selectSuite } from './select-command.js';
import { recordOfRun } from './select-evidence.fixture.js';
import { agentDiffFor } from './select-agent-diff.js';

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
      const [command, , asked] = JSON.parse(line) as [string, string, { since?: string } | undefined];
      const clock = `c:1:${written.length}`;
      const since = Number(asked?.since?.split(':')[2] ?? 0);
      const answers: Record<string, object> = {
        'watch-list': { roots: [root] },
        'get-config': { config },
        clock: { clock },
        query: { clock, is_fresh_instance: false, files: written.filter(({ at }) => at > since).map(({ file }) => file) },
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

it.skipIf(process.platform === 'win32')('requires the daemon to publish the current bytes of each agent edit', async () => {
  const git = (...args: string[]) => {
    const result = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...args], { cwd: root, encoding: 'utf8' });
    expect(result.status).toBe(0);
    return result.stdout.trim();
  };
  write('.gitattributes', 'price.ts filter=agent-test\n');
  git('config', 'filter.agent-test.clean', "sed '/agent-only/d'");
  write('price.ts', 'export const price = 1;\n');
  write('price.test.ts', 'import "./price.js";\n');
  write('other.test.ts', 'export {};\n');
  git('add', '.');
  git('commit', '-qm', 'one');
  const head = git('rev-parse', 'HEAD');
  const patch = join(sockets, 'change.patch');
  writeFileSync(patch, 'diff --git a/price.ts b/price.ts\n');
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(realpathSync(sockets), 'cache'));
  const ambiguous = join(sockets, 'ambiguous.patch');
  writeFileSync(ambiguous, 'diff --git a/d b/x.ts b/q.ts\nrename from d b/x.ts\nrename to q.ts\n');
  expect(await readAgentDiff(root, ambiguous, head)).toBeUndefined();
  writeFileSync(ambiguous, 'diff --git a/price.ts b/price.ts\nsimilarity index 100%\ncopy from price.ts\ncopy to another.ts\n');
  expect(await readAgentDiff(root, ambiguous, head)).toBeUndefined();
  const record = join(sockets, 'coverage.bin');
  await landRun(record, recordOfRun(root, head, [
    { test: { file: 'other.test.ts', complete: true, preconditions: [] }, entered: {} },
    { test: { file: 'price.test.ts', complete: true, preconditions: [] }, entered: { 'price.ts': [] } },
  ]), root);
  const request = { root, record, since: head, diff: patch, verifyDiff: 'agent', grain: 'case' } as const;
  const select = () => selectSuite(request);
  await expect(selectSuite({ ...request, reading: record })).rejects.toThrow('use an agent patch file');
  await expect(selectSuite({ ...request, execution: record })).rejects.toThrow('use an agent patch file');
  await expect(selectSuite({ ...request, ranAt: head })).rejects.toThrow('use an agent patch file');
  const read = () => agentDiffFor(root, patch, head, head);
  expect(await read()).toBeUndefined();
  expect(await select()).toMatchObject({ skip: new Set(), declined: expect.stringContaining('could not be verified') });
  await started();
  expect(said).toContain('Watchman says what moved');
  expect(await read()).toMatchObject({ paths: ['price.ts'] });
  writeFileSync(join(root, 'price.ts'), 'export const price = 1;\nimport "./other.js"; // agent-only\n');
  expect(git('hash-object', 'price.ts')).toBe(git('rev-parse', 'HEAD:price.ts'));
  expect(await read()).toBeUndefined();
  // The fake Watchman has yet to report the new content.
  writeFileSync(join(root, 'price.ts'), 'export const price = 2;\n');
  expect(await read()).toBeUndefined();
  write('price.ts', 'export const price = 2;\n');
  const unpublished = join(sockets, 'unpublished.patch');
  writeFileSync(join(root, 'style.css'), '@import "./theme.css";\n');
  writeFileSync(unpublished, 'diff --git a/style.css b/style.css\n');
  expect(await agentDiffFor(root, unpublished, head, head)).toBeUndefined();
  rmSync(join(root, 'style.css'));
  writeFileSync(join(root, 'README.md'), 'Updated documentation.\n');
  writeFileSync(patch, 'diff --git a/price.ts b/price.ts\ndiff --git a/README.md b/README.md\n');
  const selected = await select();
  expect(selected).toMatchObject({ skip: new Set(['other.test.ts']) });
  expect(selected).not.toHaveProperty('cases');
  const held = await read();
  expect(held?.paths).toEqual(['price.ts', 'README.md']);
  const missing = new Error('the before tree could not be opened');
  await expect(held!.whilePublished(Promise.reject(missing))).rejects.toBe(missing);
  rmSync(sourceIndexPath(root));
  await expect(held!.whilePublished(Promise.reject(missing))).resolves.toBeUndefined();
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
