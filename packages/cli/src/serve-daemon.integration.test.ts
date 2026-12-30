/// <depends path="./bin.ts" />
/// <depends path="./commands/daemon-run.ts" />
/// <depends path="./commands/serve-connection.ts" />
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, mkdirSync, realpathSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { landRun } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { daemonCaughtUp, daemonPlaces, holdFile, sourceIndexPath } from '@variance-authority/sense/source-index';
import { followUpsLockPath } from './commands/index-follow-ups.js';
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
  configure({});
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

/** Time for what is said nowhere. 2.5 s is longer than a waiting connection takes to find the checkout taken and ask for it again. */
const waited = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function connect(...args: string[]) {
  return connectFrom(root, ...args);
}

function connectFrom(cwd: string, ...args: string[]) {
  const child = spawn(process.execPath, [BIN, 'serve', ...args], { cwd });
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
    // The first answer comes before a daemon would start, and closing then would stop one that should not have been.
    keepsNone: async () => {
      await waited(3_000);
      expect(log).not.toContain(KEEPING);
    },
    close: async () => {
      child.stdin.end();
      await ended;
    },
  };
}

it('keeps the checkout while a connection lasts, and the next connection takes over when the first ends', async () => {
  const first = connect();
  let second: ReturnType<typeof connectFrom> | undefined;
  try {
    expect(await first.list()).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'docs_symbol' })]) } });
    await vi.waitFor(() => expect(first.log()).toContain('update 1: done'), { timeout: 15_000 });
    second = connect();
    expect(await second.list()).toMatchObject({ result: { tools: expect.any(Array) } });
    await waited(2_500);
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

it('keeps the checkout when `daemon` is true, as when no config names it', async () => {
  configure({ daemon: true });
  const server = connect();
  try {
    await server.keeps();
  } finally {
    await server.close();
  }
}, 30_000);

it('keeps the checkout and serves the workspace tools when no config is written', async () => {
  rmSync(join(root, 'variance.config.json'));
  const server = connect();
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'docs_symbol' })]) } });
    await server.keeps();
  } finally {
    await server.close();
  }
}, 30_000);

it.each([[[]], [['--just-answer']]])('selects the mainline for the questions measured from it when no config is written, served with %j', async (args) => {
  rmSync(join(root, 'variance.config.json'));
  execFileSync('git', ['remote', 'add', 'origin', root], { cwd: root });
  execFileSync('git', ['update-ref', 'refs/remotes/origin/trunk', 'HEAD'], { cwd: root });
  execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk'], { cwd: root });
  const server = connect(...args);
  try {
    const answer = await server.request('tools/call', { name: 'docs_landed', arguments: { files: ['a.ts'] } });
    expect(answer).toMatchObject({ result: { content: [{ text: expect.stringContaining('refs/remotes/origin/trunk') }] } });
    expect(answer).not.toMatchObject({ result: { isError: true } });
  } finally {
    await server.close();
  }
}, 30_000);

it('refuses a question measured from the mainline as `variance ask` does, and answers the next, where no mainline is found', async () => {
  rmSync(join(root, 'variance.config.json'));
  const server = connect();
  try {
    expect(await server.request('tools/call', { name: 'docs_landed', arguments: { files: ['a.ts'] } })).toMatchObject({
      result: { isError: true, content: [{ text: expect.stringContaining('No mainline to measure from: none is configured') }] },
    });
    expect(await server.request('tools/call', { name: 'docs_symbol', arguments: { name: 'a' } })).toMatchObject({
      result: { content: [{ text: expect.stringContaining('a.ts') }] },
    });
  } finally {
    await server.close();
  }
}, 30_000);

it.each([
  [7, 'no config', []],
  [1, 'no config', ['--just-answer']],
  [7, 'a report', []],
  [1, 'a report', ['--just-answer']],
])('answers what ran with the %i s run after an uncommitted edit, serving %s with %j', async (seconds, serving, args) => {
  rmSync(join(root, 'variance.config.json'));
  if (serving === 'a report') {
    await writeConfig(root);
    writeFileSync(join(root, 'report.json'), JSON.stringify(REPORT));
  }
  const run = (duration: number): Promise<unknown> => {
    const text = readFileSync(join(root, 'a.ts'), 'utf8');
    return landRun(testCoverageFile(root), {
      version: 3,
      instrumentation: 'fixture',
      commit: execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim(),
      tests: [{ file: 'a.test.ts', complete: true, start: Date.now() + 1_000, duration, preconditions: [] }],
      modules: [{
        file: 'a.ts',
        sourceDigest: digestString(text),
        instrumented: true,
        blocks: [{ ordinal: 0, kind: 'module', digest: digestString(text), name: '', path: '', startLine: 1, endLine: 1, source: true, testFiles: ['a.test.ts'] }],
      }],
    }, root);
  };
  writeFileSync(join(root, 'a.test.ts'), "import './a.js';\n");
  commit();
  await run(1_000);
  writeFileSync(join(root, 'a.ts'), 'export const a = 2;\n');
  await run(7_000);
  execFileSync(process.execPath, [BIN, 'index'], { cwd: root, stdio: 'ignore' });
  const server = connect(...args);
  try {
    const answer = JSON.stringify(await server.request('tools/call', { name: 'docs_slowest_tests', arguments: {} }));
    expect(answer).toMatch(new RegExp(`\\b${seconds}(?:\\.0+)? ?s\\b`, 'u'));
  } finally {
    await server.close();
  }
}, 30_000);

it.each(['other.json', 'variance.config.json'])('refuses %s named by path when it is not there', (named) => {
  rmSync(join(root, 'variance.config.json'));
  const refused = spawnSync(process.execPath, [BIN, 'serve', '--config', named], { cwd: root, encoding: 'utf8', input: '' });
  expect(refused.status).toBe(2);
  expect(refused.stderr).toContain(named);
}, 20_000);

it('serves a folder outside git, and starts no daemon there', async () => {
  rmSync(join(root, 'variance.config.json'));
  rmSync(join(root, '.git'), { recursive: true });
  const server = connect();
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.any(Array) } });
  } finally {
    await server.close();
  }
  expect(server.log()).toContain('is not in a git checkout, so no daemon keeps it');
  expect(server.log()).not.toContain(KEEPING);
}, 30_000);

it.each([[false, true], [true, false]])('reads `daemon: %s` of the checkout it keeps, not `%s` of the repository its config is in', async (here, there) => {
  configure({ daemon: here });
  const other = join(fixture, 'other');
  mkdirSync(other);
  execFileSync('git', ['init', '-q'], { cwd: other });
  writeFileSync(join(other, 'variance.config.json'), JSON.stringify({ daemon: there }));
  const server = connect('--config', join(other, 'variance.config.json'));
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.any(Array) } });
    if (here) await server.keeps();
    else await server.keepsNone();
  } finally {
    await server.close();
  }
  expect(server.log().includes(KEEPING)).toBe(here);
}, 30_000);

it.each([
  ['', {}],
  [', and refuses no other setting there', { deamon: false }],
])('obeys the root\'s `daemon: false` from a folder that has no config%s', async (_, others) => {
  configure({ daemon: false, ...others });
  const below = join(root, 'packages', 'app');
  mkdirSync(below, { recursive: true });
  const server = connectFrom(below);
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.any(Array) } });
    await server.keepsNone();
  } finally {
    await server.close();
  }
}, 20_000);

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
  ['it runs in CI', {}, 'true', []],
  ['it only answers from the last index', {}, 'false', ['--just-answer']],
] as const)('answers and starts no daemon when %s', async (_when, config, ci, args) => {
  configure(config);
  execFileSync(process.execPath, [BIN, 'index'], { cwd: root, stdio: 'ignore' });
  vi.stubEnv('CI', ci);
  const server = connect(...args);
  try {
    expect(await server.list()).toMatchObject({ result: { tools: expect.arrayContaining([expect.objectContaining({ name: 'docs_symbol' })]) } });
    await server.keepsNone();
    expect(await kept()).toBeUndefined();
  } finally {
    await server.close();
  }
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

it('still answers when the daemon fails after it started, and says why', async () => {
  const server = connect();
  try {
    await vi.waitFor(() => expect(server.log()).toContain('update 1: done'), { timeout: 15_000 });
    // A file where the daemon's folder of questions was: its next read of the folder throws.
    const { questions } = daemonPlaces(sourceIndexPath(root));
    rmSync(questions, { recursive: true });
    writeFileSync(questions, '');
    await vi.waitFor(() => expect(server.log()).toContain('no daemon keeps this checkout'), { timeout: 10_000 });
    expect(await server.list()).toMatchObject({ result: { tools: expect.any(Array) } });
  } finally {
    await server.close();
  }
}, 40_000);

it('keeps the index its answers come from when it starts below the repository root', async () => {
  const below = join(root, 'packages', 'app');
  mkdirSync(below, { recursive: true });
  writeFileSync(join(below, 'package.json'), '{"name":"app","type":"module","exports":"./c.ts"}');
  writeFileSync(join(below, 'c.ts'), 'export const c = 3;\n');
  const server = connectFrom(below, '--config', join(root, 'variance.config.json'));
  try {
    await vi.waitFor(() => expect(server.log()).toContain('update 1: done'), { timeout: 15_000 });
    expect(server.log()).toContain(`Keeping the index of ${below} current`);
    writeFileSync(join(below, 'c.ts'), 'export const renamed = 4;\n');
    // A question ends the rest after an update, which is nine times as long as the update was.
    expect(await server.request('tools/call', { name: 'docs_symbol', arguments: { name: 'renamed' } })).toMatchObject({
      result: { content: [{ text: expect.stringContaining('c.ts') }] },
    });
    await vi.waitFor(() => expect(server.log()).toContain('update 2: done'), { timeout: 15_000 });
  } finally {
    await server.close();
  }
}, 40_000);

it('makes no folder in a checkout that is being deleted, and keeps it again once its packages are installed anew', async () => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
  const [first, second] = [connect(), connect()];
  try {
    await vi.waitFor(() => expect(first.log() + second.log()).toContain('update 1: done'), { timeout: 15_000 });
    // As far as deleting the checkout comes: the cache is gone, other files are not yet.
    rmSync(join(root, 'node_modules'), { recursive: true, maxRetries: 10, retryDelay: 50 });
    writeFileSync(join(root, 'a.ts'), 'export const a = 2;\n');
    await waited(2_500);
    expect(existsSync(join(root, 'node_modules'))).toBe(false);
    mkdirSync(join(root, 'node_modules'));
    await vi.waitFor(() => expect(kept()).toBeDefined(), { timeout: 5_000 });
  } finally {
    await Promise.all([first.close(), second.close()]);
  }
}, 40_000);

it('makes no folder again from an update that runs while the packages are deleted', async () => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
  const source = (name: string) => { for (let at = 0; at < 1_500; at += 1) writeFileSync(join(root, `f${at}.ts`), `export const ${name}${at} = ${at};\n`); };
  source('a');
  execFileSync('git', ['add', '.'], { cwd: root });
  const connected = connect();
  try {
    await vi.waitFor(() => expect(connected.log()).toContain('update 1: done'), { timeout: 15_000 });
    const lock = followUpsLockPath(sourceIndexPath(root));
    await vi.waitFor(() => expect(existsSync(lock)).toBe(false), { timeout: 15_000 });
    source('b');
    // The update takes this lock before it writes anything, and starts after a rest nine times as long as the last one was.
    await vi.waitFor(() => expect(existsSync(lock)).toBe(true), { timeout: 45_000, interval: 5 });
    rmSync(join(root, 'node_modules'), { recursive: true, maxRetries: 10, retryDelay: 5 });
    await vi.waitFor(() => expect(connected.log()).toContain('update 2: '), { timeout: 15_000 });
    await waited(2_500);
    expect(existsSync(join(root, 'node_modules'))).toBe(false);
  } finally {
    await connected.close();
  }
}, 90_000);

it.each([{}, { share: { kind: 'git', sourceIndex: true } }])('makes no folder from an update that starts once the packages are deleted, with %j', (config) => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
  configure(config);
  execFileSync('git', ['remote', 'add', 'origin', root], { cwd: root });
  execFileSync('git', ['update-ref', 'refs/remotes/origin/main', 'HEAD'], { cwd: root });
  execFileSync('git', ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main'], { cwd: root });
  vi.stubEnv('VARIANCE_AUTHORITY_INDEX_FOLDER', dirname(sourceIndexPath(root)));
  const update = spawnSync(process.execPath, [BIN, 'index'], { cwd: root, encoding: 'utf8' });
  expect(update.stderr).toContain('source index not written');
  expect(existsSync(join(root, 'node_modules'))).toBe(false);
}, 20_000);

it('leaves a deleted checkout deleted while another connection waits to keep it', async () => {
  // The cache is in the checkout, as it is by default, so a claim would create the checkout again.
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', undefined);
  const first = connect();
  let second: ReturnType<typeof connectFrom> | undefined;
  try {
    await vi.waitFor(() => expect(first.log()).toContain('update 1: done'), { timeout: 15_000 });
    second = connect();
    await second.list();
    // The daemon may write its index into a folder that is just being emptied.
    rmSync(root, { recursive: true, maxRetries: 10, retryDelay: 50 });
    // The claim is deleted before the folder is, so the second connection may keep the checkout for that moment.
    await vi.waitFor(() => expect(first.log() + second?.log()).toContain('is gone; its daemon stops'), { timeout: 10_000 });
    await waited(2_500);
    expect(existsSync(root)).toBe(false);
  } finally {
    await Promise.all([first.close(), second?.close()]);
  }
}, 40_000);

it('answers what was asked before the connection closed', async () => {
  const said = execFileSync(process.execPath, [BIN, 'serve'], {
    cwd: root,
    input: `${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' })}\n`,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  expect(JSON.parse(said)).toMatchObject({ result: { tools: expect.any(Array) } });
}, 20_000);
