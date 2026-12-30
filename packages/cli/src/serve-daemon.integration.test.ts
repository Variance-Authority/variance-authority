/// <depends path="./bin.ts" />
/// <depends path="./commands/daemon-run.ts" />
/// <depends path="./commands/serve-connection.ts" />
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { daemonCaughtUp, daemonPlaces, holdFile, sourceIndexPath } from '@variance-authority/sense/source-index';
import { BIN, REPORT, writeConfig } from './serve.fixture.js';

/** `daemon` in variance.config.json: whether a `variance serve` connection keeps the checkout's daemon. */

const KEEPING = 'Keeping the index';

let fixture: string;
let root: string;

beforeEach(() => {
  fixture = realpathSync(mkdtempSync(join(tmpdir(), 'variance-serve-daemon-')));
  root = join(fixture, 'checkout');
  mkdirSync(root);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(fixture, 'cache'));
  vi.stubEnv('WATCHMAN_SOCK', join(fixture, 'no-watchman'));
  vi.stubEnv('CI', 'false');
  writeFileSync(join(root, 'package.json'), '{"name":"workspace","type":"module","exports":"./a.ts"}');
  writeFileSync(join(root, 'a.ts'), 'export const a = 1;\n');
  execFileSync('git', ['init', '-q'], { cwd: root });
  configure({ daemon: true });
  commit();
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(fixture, { recursive: true, force: true });
});

function configure(config: object): void {
  writeFileSync(join(root, 'variance.config.json'), JSON.stringify(config));
}

function commit(): void {
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'one'], { cwd: root });
}

/** Whether a daemon keeps the checkout: undefined says none does. */
const kept = () => daemonCaughtUp(sourceIndexPath(root), () => undefined);

function connect(...args: string[]) {
  const child = spawn(process.execPath, [BIN, 'serve', ...args], { cwd: root });
  const ended = once(child, 'close');
  const replies = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  let log = '';
  child.stderr.setEncoding('utf8').on('data', (text: string) => { log += text; });
  const request = async (method: string, params?: object): Promise<unknown> => {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method, params })}\n`);
    const reply = await replies.next();
    if (reply.done) throw new Error(log);
    return JSON.parse(reply.value);
  };
  return {
    request,
    list: () => request('tools/list'),
    log: () => log,
    keeps: () => vi.waitFor(() => expect(log).toContain(KEEPING), { timeout: 15_000 }),
    close: async () => {
      child.stdin.end();
      await ended;
    },
  };
}

it('keeps the checkout while a connection lasts, and the next connection takes over when the first ends', async () => {
  const first = connect();
  let second: ReturnType<typeof connect> | undefined;
  try {
    expect(await first.list()).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'docs_symbol' })]) } });
    await vi.waitFor(() => expect(first.log()).toContain('update 1: done'), { timeout: 15_000 });
    second = connect();
    expect(await second.list()).toMatchObject({ result: { tools: expect.any(Array) } });
    expect(second.log()).not.toContain(KEEPING);
    await first.close();
    await second.keeps();
    writeFileSync(join(root, 'b.ts'), 'export const b = 2;\n');
    expect(await kept()).toBe(true);
    expect(await second.request('tools/call', { name: 'docs_symbol', arguments: { name: 'b' } })).toMatchObject({
      result: { content: [expect.objectContaining({ text: expect.stringContaining('b.ts') })] },
    });
  } finally {
    await Promise.all([first.close(), second?.close()]);
  }
  expect(await kept()).toBeUndefined();
}, 60_000);

it('keeps the checkout for a config that renders, beside its report tools', async () => {
  await writeConfig(root, { daemon: true });
  writeFileSync(join(root, 'report.json'), JSON.stringify(REPORT));
  const server = connect();
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'variance_diff' })]) } });
    await server.keeps();
  } finally {
    await server.close();
  }
}, 30_000);

it.each([
  ['`daemon` is false', { daemon: false }, 'false', []],
  ['`daemon` is absent', {}, 'false', []],
  ['it runs in CI', { daemon: true }, 'true', []],
  ['it only answers from the last index', { daemon: true }, 'false', ['--just-answer']],
] as const)('answers and starts no daemon when %s', async (_when, config, ci, args) => {
  configure(config);
  execFileSync(process.execPath, [BIN, 'index'], { cwd: root, stdio: 'ignore' });
  vi.stubEnv('CI', ci);
  const server = connect(...args);
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'docs_symbol' })]) } });
    expect(await kept()).toBeUndefined();
  } finally {
    await server.close();
  }
  expect(server.log()).not.toContain(KEEPING);
}, 20_000);

it('keeps the checkout again after another process replaced its claim and released it', async () => {
  const server = connect();
  try {
    await server.keeps();
    const { hold } = daemonPlaces(sourceIndexPath(root));
    rmSync(hold);
    const replacement = holdFile(hold);
    expect(replacement).toBeDefined();
    try {
      await vi.waitFor(() => expect(server.log()).toContain('Another daemon keeps this checkout'), { timeout: 5_000 });
    } finally {
      replacement?.release();
    }
    await vi.waitFor(() => expect(server.log().match(/Keeping the index/gu)).toHaveLength(2), { timeout: 10_000 });
  } finally {
    await server.close();
  }
}, 40_000);

it('still answers when the daemon cannot start, and says why', async () => {
  // A file where the daemon's folder of questions goes: the claim cannot be made.
  const { questions } = daemonPlaces(sourceIndexPath(root));
  mkdirSync(join(questions, '..'), { recursive: true });
  writeFileSync(questions, '');
  const server = connect();
  try {
    await vi.waitFor(() => expect(server.log()).toContain('no daemon keeps this checkout'), { timeout: 10_000 });
    expect(await server.list()).toMatchObject({ result: { tools: expect.any(Array) } });
  } finally {
    await server.close();
  }
}, 20_000);

it('answers what was asked before the connection closed', async () => {
  const said = execFileSync(process.execPath, [BIN, 'serve'], {
    cwd: root,
    input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  expect(JSON.parse(said)).toMatchObject({ result: { tools: expect.any(Array) } });
}, 20_000);
