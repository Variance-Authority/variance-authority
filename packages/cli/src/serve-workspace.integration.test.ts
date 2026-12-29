/// <depends path="./bin.ts" />
/// <depends path="./commands/daemon-run.ts" />
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { daemonChanges } from '@variance-authority/sense/checkout';
import { daemonCaughtUp, daemonPlaces, holdFile, sourceIndexPath } from '@variance-authority/sense/source-index';
import { BIN } from './serve.fixture.js';

let fixture: string;
let root: string;

beforeEach(() => {
  fixture = realpathSync(mkdtempSync(join(tmpdir(), 'variance-serve-workspace-')));
  root = join(fixture, 'checkout');
  mkdirSync(root);
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(fixture, 'cache'));
  vi.stubEnv('WATCHMAN_SOCK', join(fixture, 'no-watchman'));
  vi.stubEnv('CI', 'false');
  writeFileSync(join(root, 'package.json'), '{"name":"workspace","type":"module","exports":"./a.ts"}');
  writeFileSync(join(root, 'a.ts'), 'export const a = 1;\n');
  execFileSync('git', ['init', '-q'], { cwd: root });
  execFileSync('git', ['add', '.'], { cwd: root });
  execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', 'commit', '-qm', 'one'], { cwd: root });
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(fixture, { recursive: true, force: true });
});

function connect(...args: string[]) {
  const child = spawn(process.execPath, [BIN, 'serve', '--workspace', ...args], { cwd: root });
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
    close: async () => {
      child.stdin.end();
      await ended;
    },
  };
}

it('keeps the checkout current before a tool call and hands it to a second session when the first ends', async () => {
  const first = connect();
  let second: ReturnType<typeof connect> | undefined;
  try {
    expect(await first.list()).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'docs_symbol' })]) } });
    await vi.waitFor(() => expect(first.log()).toContain('update 1: done'), { timeout: 15_000 });
    second = connect();
    const waiting = second;
    expect(await second.list()).toMatchObject({ result: { tools: expect.any(Array) } });
    expect(second.log()).not.toContain('Keeping the index');
    await first.close();
    await vi.waitFor(() => expect(waiting.log()).toContain('Keeping the index'), { timeout: 10_000 });
    writeFileSync(join(root, 'b.ts'), 'export const b = 2;\n');
    expect(await daemonChanges(root)).toEqual({ changed: ['b.ts'], gone: [] });
    expect(await daemonCaughtUp(sourceIndexPath(root), () => undefined)).toBe(true);
  } finally {
    await Promise.all([first.close(), second?.close()]);
  }
  expect(await daemonCaughtUp(sourceIndexPath(root), () => undefined)).toBeUndefined();
}, 35_000);

it.each([
  ['read-only mode', 'false', ['--just-answer']],
  ['CI', 'true', []],
] as const)('lists the tools without starting a watcher in %s', async (_mode, ci, args) => {
  vi.stubEnv('CI', ci);
  const server = connect(...args);
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.any(Array) } });
    expect(await daemonCaughtUp(sourceIndexPath(root), () => undefined)).toBeUndefined();
  } finally {
    await server.close();
  }
  expect(server.log()).not.toContain('Keeping the index');
});

it('answers again after a tool call finds no published workspace', async () => {
  const server = connect('--just-answer');
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.any(Array) } });
    expect(await server.request('tools/call', { name: 'docs_packages' })).toMatchObject({
      result: { isError: true, content: [expect.objectContaining({ text: expect.stringContaining('no readable workspace snapshot') })] },
    });
    expect(await server.request('ping')).toMatchObject({ result: {} });
  } finally {
    await server.close();
  }
});

it('resumes tracking if another process replaces the checkout claim and then releases it', async () => {
  const server = connect();
  try {
    await vi.waitFor(() => expect(server.log()).toContain('Keeping the index'), { timeout: 10_000 });
    const { hold } = daemonPlaces(sourceIndexPath(root));
    rmSync(hold);
    const replacement = holdFile(hold);
    expect(replacement).toBeDefined();
    try {
      await vi.waitFor(() => expect(server.log()).toContain('Another daemon keeps this checkout'), { timeout: 5_000 });
    } finally {
      replacement?.release();
    }
    await vi.waitFor(() => expect(server.log().match(/Keeping the index/gu)).toHaveLength(2), { timeout: 5_000 });
  } finally {
    await server.close();
  }
}, 25_000);
