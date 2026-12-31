/// <depends path="../bin.ts" />
/// <depends path="./daemon-run.ts" />
/// <depends path="../../../help/src/bin.ts" />
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, expect, it, vi } from 'vitest';
import { daemonCaughtUp, daemonPlaces, daemonRuns, inIndexTurn, sourceIndexPath } from '@variance-authority/sense/source-index';
import { takenTree } from './daemon-tree.fixture.js';
import { deleteFolder } from './deleted-folder.fixture.js';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const node = [process.execPath, fileURLToPath(new URL('../../dist/bin.js', import.meta.url))];
const help = fileURLToPath(new URL('../../../help/dist/bin.js', import.meta.url));
const native = [fileURLToPath(new URL(bin.variance, manifest))];
/** No Watchman on it: the operating system's own events are what every machine has. */
const env: NodeJS.ProcessEnv = { ...process.env, WATCHMAN_SOCK: join(tmpdir(), 'variance-no-watchman') };
/** The suite's own cache is outside the checkout; most of these keep it inside, as a project does. */
const elsewhere = env['VARIANCE_AUTHORITY_CACHE'];
const cacheAt = (path: string | undefined): void => { vi.stubEnv('VARIANCE_AUTHORITY_CACHE', path); env['VARIANCE_AUTHORITY_CACHE'] = path; };

let root: string;
let daemon: ChildProcess;
let said = '';

const variance = (program: readonly string[], args: readonly string[]): { status: number | null; stdout: string; stderr: string } =>
  spawnSync(program[0]!, [...program.slice(1), ...args], { cwd: root, encoding: 'utf8', env, timeout: 60_000 });
const git = (...args: string[]): void => { expect(spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t.invalid', ...args], { cwd: root }).status).toBe(0); };
const write = (path: string, text: string): void => {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
};
const updates = (): number => said.split('\n').filter((line) => line.startsWith('update ')).length;
const uses = (program: readonly string[]): string => {
  const { stdout, stderr } = variance(program, ['ask', 'uses', '--name', 'price']);
  expect(stderr).toBe('');
  return stdout;
};

/**
 * A command run here holds back what the daemon printed. It prints an update before it answers, so it is in the
 * pipe by now, and the first turn may end before the pipe is read.
 */
const heard = (): Promise<void> => new Promise((resolve) => { setImmediate(() => setImmediate(resolve)); });

/** Asked until nothing is left to update, so the next answer owes nothing to an earlier edit. */
const settled = async (): Promise<string> => {
  for (;;) {
    const before = updates();
    const answer = uses(native);
    await heard();
    if (updates() === before) return answer;
  }
};

const started = async (): Promise<void> => {
  said = '';
  daemon = spawn(native[0]!, ['daemon'], { cwd: root, env });
  for (const stream of [daemon.stdout!, daemon.stderr!]) stream.setEncoding('utf8').on('data', (text: string) => { said += text; });
  await vi.waitFor(() => expect(said).toContain('update 1: done'), { timeout: 30_000 });
};

const stopped = async (): Promise<void> => {
  if (daemon.exitCode !== null || daemon.signalCode !== null) return;
  const ended = new Promise((resolve) => { daemon.once('exit', resolve); });
  daemon.kill('SIGTERM');
  await ended;
};

beforeAll(async () => {
  root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-daemon-')));
  cacheAt(join(root, 'node_modules/.cache/variance-authority'));
  write('package.json', JSON.stringify({ name: 'shop', version: '1.0.0', private: true, type: 'module', exports: './src/price.ts' }));
  write('.gitignore', 'node_modules\nout\n');
  write('src/price.ts', 'export const price = 1;\n');
  git('init', '-q', '-b', 'main');
  git('add', '.');
  git('commit', '-qm', 'one');
  await started();
}, 40_000);

afterAll(async () => {
  if (daemon.exitCode === null && daemon.signalCode === null) {
    const ended = new Promise((resolve) => { daemon.once('exit', resolve); });
    daemon.kill('SIGKILL');
    await ended;
  }
  rmSync(root, { recursive: true, force: true });
  vi.unstubAllEnvs();
});

it.each([['native', native], ['Node', node]] as const)('a question of the %s command sees the edit made just before it', (name, program) => {
  const importer = `src/${name}/basket.ts`;
  // A folder nobody watched yet, so the file in it is the hard one to hear.
  write(importer, "import { price } from '../price.js';\nexport const basket = price;\n");
  const answer = uses(program);
  expect(answer).toContain(importer);
  expect(answer).not.toContain('may miss later changes');
  rmSync(join(root, importer));
  expect(uses(program)).not.toContain(importer);
});

it('a question over MCP sees an importer added while the server was up', async () => {
  const server = spawn(process.execPath, [help, '.'], { cwd: root, env });
  try {
    const replies = createInterface({ input: server.stdout! })[Symbol.asyncIterator]();
    const call = async (id: number, method: string, params: object): Promise<string> => {
      server.stdin!.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`);
      return (await replies.next()).value as string;
    };
    const asked = { name: 'docs_uses', arguments: { name: 'price' } };
    await settled();
    const before = updates();
    // Git's lock holds off every update nobody asked for, and connecting asks for none.
    write('.git/index.lock', '');
    write('src/idle.ts', 'export const idle = 1;\n');
    await call(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    await call(5, 'tools/list', {});
    uses(native);
    await heard();
    // The one this question asked for.
    expect(updates()).toBe(before + 1);
    rmSync(join(root, '.git/index.lock'));
    expect(await call(2, 'tools/call', asked)).not.toContain('src/mcp.ts');
    write('src/mcp.ts', "import { price } from './price.js';\nexport const mcp = price;\n");
    const answer = await call(3, 'tools/call', asked);
    expect(answer).toContain('src/mcp.ts');
    expect(answer).not.toMatch(/may miss|not compared/u);
    rmSync(join(root, 'src/mcp.ts'));
    expect(await call(4, 'tools/call', asked)).not.toContain('src/mcp.ts');
  } finally {
    const ended = new Promise((resolve) => { server.once('exit', resolve); });
    server.kill();
    await ended;
  }
});

it('a question after a branch switch answers from the branch switched to', () => {
  git('switch', '-qc', 'other');
  write('src/other.ts', "import { price } from './price.js';\nexport const other = price;\n");
  git('add', '.');
  git('commit', '-qm', 'two');
  expect(uses(native)).toContain('src/other.ts');
  git('switch', '-q', 'main');
  expect(uses(native)).not.toContain('src/other.ts');
  git('switch', '-q', 'other');
  expect(uses(native)).toContain('src/other.ts');
});

it('a question sees a file that only git was told about', async () => {
  write('out/kept.ts', "import { price } from '../src/price.js';\nexport const kept = price;\n");
  expect(uses(native)).not.toContain('out/kept.ts');
  git('add', '-f', 'out/kept.ts');
  expect(uses(native)).toContain('out/kept.ts');
  git('rm', '-q', '--cached', 'out/kept.ts');
  expect(uses(native)).not.toContain('out/kept.ts');
});

it('a question sees a tracked file go with the ignored folder that held it', async () => {
  write('out/deep/held.ts', "import { price } from '../../src/price.js';\nexport const held = price;\n");
  git('add', '-f', 'out/deep/held.ts');
  expect(await settled()).toContain('out/deep/held.ts');
  const away = `${root}-away`;
  renameSync(join(root, 'out'), away);
  try {
    expect(uses(native)).not.toContain('out/deep/held.ts');
  } finally {
    renameSync(away, join(root, 'out'));
    git('rm', '-q', '--cached', 'out/deep/held.ts');
  }
});

it("a question sees a file leave when only git's own exclude list names it", async () => {
  write('src/excluded.ts', "import { price } from './price.js';\nexport const excluded = price;\n");
  expect(await settled()).toContain('src/excluded.ts');
  const before = updates();
  appendFileSync(join(root, '.git/info/exclude'), '\nsrc/excluded.ts\n');
  expect(uses(native)).not.toContain('src/excluded.ts');
  await heard();
  expect(updates()).toBe(before + 1);
  appendFileSync(join(root, '.git/info/exclude'), '\nsrc/unasked.ts\n');
  await vi.waitFor(() => expect(updates()).toBe(before + 2), { timeout: 20_000 });
});

it('a question sees an edit in a folder replaced by another of its name', () => {
  write('src/again/one.ts', 'export const one = 1;\n');
  uses(native);
  rmSync(join(root, 'src/again'), { recursive: true });
  write('src/again/one.ts', 'export const one = 1;\n');
  uses(native);
  write('src/again/two.ts', "import { price } from '../price.js';\nexport const two = price;\n");
  expect(uses(native)).toContain('src/again/two.ts');
});

it('keeps on after its cache is deleted, and answers from the index somebody makes next', async () => {
  const index = sourceIndexPath(root);
  await deleteFolder(dirname(index));
  write('src/late.ts', "import { price } from './price.js';\nexport const late = price;\n");
  // The daemon makes no folder that somebody deleted, and keeps the one an index makes.
  expect(variance(native, ['index']).status).toBe(0);
  await vi.waitFor(() => expect(existsSync(`${daemonPlaces(index).hold}.holder`)).toBe(true), { timeout: 5_000 });
  write('src/later.ts', "import { price } from './price.js';\nexport const later = price;\n");
  expect(uses(native)).toContain('src/later.ts');
  expect(daemon.exitCode).toBe(null);
});

const declares = (name: string): string => variance(native, ['ask', 'symbol', '--name', name]).stdout;
const installs = (at: string, name: string, declared: string): void => {
  write(`${at}/package.json`, JSON.stringify({ name, version: '1.0.0', type: 'module', types: 'index.d.ts' }));
  write(`${at}/index.d.ts`, `export declare function ${declared}(): number;\n`);
};

it('a question sees what an installed package declares now, though git ignores it', async () => {
  write('package.json', JSON.stringify({ name: 'shop', version: '1.0.0', private: true, type: 'module', exports: './src/price.ts', dependencies: { tax: '1.0.0', kit: '1.0.0' } }));
  installs('node_modules/tax', 'tax', 'vat');
  // Kept in a store of the installed packages and linked, as some package managers do.
  installs('node_modules/.store/kit/package', 'kit', 'saw');
  symlinkSync('.store/kit/package', join(root, 'node_modules/kit'));
  write('src/taxed.ts', "import { vat } from 'tax';\nimport { saw } from 'kit';\nexport const taxed = [vat, saw];\n");
  await settled();
  expect(declares('vat')).toContain('node_modules/tax/index.d.ts');
  installs('node_modules/tax', 'tax', 'levy');
  expect(declares('levy')).toContain('node_modules/tax/index.d.ts');
  expect(declares('saw')).toContain('kit');
  installs('node_modules/.store/kit/package', 'kit', 'plane');
  expect(declares('plane')).toContain('kit@1.0.0');
});

it('a question sees a file leave with a `.gitignore` that ignores itself', async () => {
  write('gen/made.ts', "import { price } from '../src/price.js';\nexport const made = price;\n");
  expect(await settled()).toContain('gen/made.ts');
  write('gen/.gitignore', '*\n');
  expect(uses(native)).not.toContain('gen/made.ts');
});

it('does not call an answer current while a manifest cannot be read', async () => {
  const manifest = readFileSync(join(root, 'package.json'), 'utf8');
  await settled();
  write('package.json', '{');
  // Again, since the second update finds the index as the first one left it.
  for (const time of ['first', 'second']) expect(variance(native, ['ask', 'uses', '--name', 'price']).stderr, time).toContain('could not update the index');
  write('package.json', manifest);
  await vi.waitFor(() => expect(said).toContain('questions: not published'), { timeout: 10_000 });
  expect(uses(native)).toContain('src/price.ts');
});

it('a question sees what a package linked from a folder git ignores declares now', async () => {
  write('package.json', JSON.stringify({ name: 'shop', version: '1.0.0', private: true, type: 'module', exports: './src/price.ts', dependencies: { tax: '1.0.0', kit: '1.0.0', dep: '1.0.0' } }));
  installs('out/linked/dep', 'dep', 'firstLinked');
  symlinkSync(join(root, 'out/linked/dep'), join(root, 'node_modules/dep'), 'junction');
  write('src/dep.ts', "import { firstLinked } from 'dep';\nexport const linked = firstLinked();\n");
  await settled();
  expect(declares('firstLinked')).toContain('dep@1.0.0');
  installs('out/linked/dep', 'dep', 'secondLinked');
  expect(declares('secondLinked')).toContain('dep@1.0.0');
});

it('makes no update of files git ignores', async () => {
  await settled();
  const before = updates();
  for (let file = 0; file < 50; file += 1) write(`out/${file}.js`, 'export {};\n');
  // A checkout the files had made dirty would be updated for this question.
  expect(uses(native)).toContain('src/price.ts');
  await heard();
  expect(updates()).toBe(before);
});

it('a runner that asks right after an edit is told what changed, though the update for it writes into the checkout', async () => {
  await settled();
  for (const price of [1, 2, 3]) {
    write('src/edited.ts', `export const edited = ${price};\n`);
    const tree = await takenTree(root);
    tree.close();
    expect(tree.whole).toBe(false);
  }
  rmSync(join(root, 'src/edited.ts'));
});

it('a runner is told what changed while the index is still being updated, and the index is waited for only when asked about', async () => {
  await settled();
  const index = sourceIndexPath(root);
  let indexed: Promise<boolean | undefined> | undefined;
  // No update can start while another process has the index's turn.
  await inIndexTurn(root, async () => {
    write('src/edited.ts', "import { price } from './price.js';\nexport const edited = price;\n");
    const run = async (): Promise<void> => {
      const tree = await takenTree(root);
      tree.close();
      expect(tree.whole).toBe(false);
    };
    await run();
    let letGo = false;
    indexed = daemonCaughtUp(index, () => {}).finally(() => { letGo = true; });
    // Asked after it and answered before it.
    await run();
    expect(letGo).toBe(false);
  }, () => {}, () => {});
  expect(await indexed).toBe(true);
  expect(uses(native)).toContain('src/edited.ts');
  rmSync(join(root, 'src/edited.ts'));
});

it('a command that reads no source index does not have it updated', async () => {
  await settled();
  const before = updates();
  // Git's lock holds off every update nobody asked for.
  write('.git/index.lock', '');
  write('src/late.ts', "import { price } from './price.js';\nexport const late = price;\n");
  expect(variance(node, ['prune']).stderr).not.toContain('daemon');
  expect(uses(native)).toContain('src/late.ts');
  await heard();
  // The one this question asked for.
  expect(updates()).toBe(before + 1);
  rmSync(join(root, '.git/index.lock'));
});

it('refuses a second daemon on the checkout', () => {
  const second = variance(native, ['daemon']);
  expect(second.status).toBe(2);
  expect(second.stderr).toContain('A daemon already keeps the index of this checkout');
});

it('keeps no question waiting once it is stopped', async () => {
  const ended = new Promise((resolve) => { daemon.once('exit', resolve); });
  daemon.kill('SIGTERM');
  expect(await ended).toBe(0);
  expect(uses(native)).toContain('may miss later changes');
});

it('asks the daemon once for a question the native command hands to Node', () => {
  const index = sourceIndexPath(root);
  const { questions } = daemonPlaces(index);
  // A daemon that says it runs, and a file where questions are left, which no user can write one into.
  const runs = daemonRuns(index);
  rmSync(questions, { recursive: true, force: true });
  writeFileSync(questions, '');
  try {
    const { stderr } = variance(native, ['ask', 'search', '--query', 'price', '--offset', '1']);
    expect(stderr.split('could not be asked to catch up')).toHaveLength(2);
  } finally {
    runs.release();
    rmSync(questions);
  }
});

it.each([['native', native], ['Node', node]])('a question the daemon did not answer does not wait for the follow-ups after it (%s)', (_, program) => {
  const index = sourceIndexPath(root);
  const { questions } = daemonPlaces(index);
  const runs = daemonRuns(index);
  rmSync(questions, { recursive: true, force: true });
  writeFileSync(questions, '');
  // This process lives through the test, so a wait for it would never end.
  writeFileSync(`${index}.follow-ups`, JSON.stringify({ pid: process.pid, log: 'none' }));
  try {
    const { status, stdout, stderr } = variance(program, ['ask', 'uses', '--name', 'price']);
    expect(status).toBe(0);
    expect(stdout).toContain('may miss later changes');
    expect(stderr).toContain('could not be asked to catch up');
    expect(stderr).not.toContain('waiting for process');
  } finally {
    runs.release();
    rmSync(questions);
    rmSync(`${index}.follow-ups`);
  }
});

it('a question sees the installed packages replaced by a rename', async () => {
  // Outside the folder that is renamed, which would take the questions with it.
  cacheAt(join(root, 'out/cache'));
  await started();
  installs('out/fresh/tax', 'tax', 'duty');
  await settled();
  expect(declares('levy')).toContain('node_modules/tax/index.d.ts');
  renameSync(join(root, 'node_modules'), join(root, 'out/old'));
  renameSync(join(root, 'out/fresh'), join(root, 'node_modules'));
  expect(declares('duty')).toContain('node_modules/tax/index.d.ts');
  const ended = new Promise((resolve) => { daemon.once('exit', resolve); });
  daemon.kill('SIGTERM');
  await ended;
}, 45_000);

it('test runs stop making updates once an edit is indexed, though git lists the cache an update writes', async () => {
  await stopped();
  cacheAt(join(root, 'cache'));
  await started();
  await stopped();
  // The index is there now, so git names it as a new file when this one starts.
  await started();
  await settled();
  write('src/shown.ts', 'export const shown = 1;\n');
  // The edit is indexed within the first runs. Each run made an update of its own while the daemon took its index for an edit.
  let quiet = 0;
  for (let run = 0; run < 7 && quiet < 2; run += 1) {
    const before = updates();
    (await takenTree(root)).close();
    // The deadline is longer than an update and the rest after it.
    quiet = await vi.waitFor(() => { expect(updates()).toBeGreaterThan(before); }, 2_000).then(() => 0, () => quiet + 1);
  }
  expect(quiet).toBe(2);
  await stopped();
  rmSync(join(root, 'cache'), { recursive: true });
}, 60_000);

it('a runner in one folder of a repository is given no list by the daemon of that folder, and asks git itself', async () => {
  await stopped();
  const top = root;
  root = join(top, 'src');
  cacheAt(join(top, 'node_modules/.cache/folder'));
  try {
    await started();
    write('price.ts', 'export const price = 4;\n');
    const taken = await takenTree(root);
    expect(taken.whole).toBe(true);
    taken.close();
  } finally {
    await stopped();
    root = top;
  }
}, 45_000);

it('sees the edit before a question, and stops when the checkout is deleted, with its cache outside it', async () => {
  cacheAt(elsewhere);
  await started();
  write('src/outside.ts', "import { price } from './price.js';\nexport const outside = price;\n");
  const answer = uses(native);
  expect(answer).toContain('src/outside.ts');
  expect(answer).not.toContain('may miss later changes');
  const ended = new Promise((resolve) => { daemon.once('exit', resolve); });
  rmSync(root, { recursive: true, force: true, maxRetries: 5 });
  expect(await ended, said).toBe(0);
  expect(existsSync(root)).toBe(false);
}, 45_000);
