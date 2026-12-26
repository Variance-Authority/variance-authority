/// <depends path="../../test/fixtures/recorded/vitest.config.mjs" />
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { appendFile, cp, mkdir, rm, symlink, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { expect, vi } from 'vitest';
import { replaysTogether } from '../../../../tools/tla-replay.js';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { committedCheckout, repository } from './committed-checkout.fixture.js';
import { indexOutput } from './index-command.js';
import { git } from './review-fixture.js';
import { selectOutput } from './select-command.js';
import cases from './__fixtures__/select-install-graph.cases.json' with { type: 'json' };

// The fixtures have no mainline, which a CI run refuses to do without.
vi.mock('ci-info', () => ({ isCI: false }));

// Test plan: tools/tla-test-plans/source-graph-selection.json

const dependency = 'graph-gate-sample';
const testFile = 'src/work.test.ts';
const peerFile = 'src/peer.test.ts';
const imports = { [dependency]: '^1.0.0' };
const config = readFileSync(join(repository, 'packages/cli/test/fixtures/recorded/vitest.config.mjs'), 'utf8');

function run(root: string, args: readonly string[] = [], gateCache?: string) {
  const { VARIANCE_AUTHORITY_SINCE: _since, VARIANCE_AUTHORITY_BUDGET: _budget, ...env } = process.env;
  return promisify(execFile)(process.execPath, [join(repository, 'node_modules', 'vitest', 'vitest.mjs'), 'run', ...args], {
    cwd: root,
    env: gateCache === undefined ? env : { ...env, VARIANCE_AUTHORITY_SINCE: 'HEAD', VARIANCE_AUTHORITY_CACHE: gateCache },
  });
}

interface GateReading {
  readonly because: string;
  readonly ground?: string;
  readonly skip: readonly string[];
  readonly incomplete?: readonly string[];
  readonly widened?: string;
  readonly notes?: readonly string[];
}

async function selected(root: string): Promise<GateReading> {
  return JSON.parse((await selectOutput({ cwd: root, format: 'json' })).out) as GateReading;
}

function decided(reading: GateReading) {
  const admits = !reading.skip.includes(testFile);
  const hasGap = reading.widened !== undefined || reading.incomplete?.includes(testFile) === true;
  // The answer says that nothing placed the changed lockfile, and names it.
  const named = (reading.notes ?? []).some((line) => line.includes('package-lock.json') && /selected for it|holds no measurement of/u.test(line));
  return { admits, decision: !admits ? 'skip' : hasGap ? 'gap' : 'keep', named };
}

replaysTogether('runs the test that evidence points at, and names the lockfile that nothing could place', cases, async (questions) => {
  const moved = await packageMoved();
  const moments: Readonly<Record<string, GateReading>> = { ...moved, 'incomplete recording': await runUnfinished() };
  // Both histories run the test at these moments, and it fails there.
  expect(questions.filter(({ fails }) => fails).map(({ name }) => name).sort())
    .toEqual(['current graph with an importer', 'incomplete recording', 'old graph with a package bump', 'old graph with an importer']);
  return questions.map(({ name }) => {
    const reading = moments[name];
    if (reading === undefined) throw new Error(`No history reaches the exported moment ${name}`);
    return decided(reading);
  });
}, 120_000);

async function install(root: string, version: string, mode: string): Promise<void> {
  const packageDir = join(root, 'node_modules', dependency);
  const lock = {
    name: 'install-graph-test',
    lockfileVersion: 3,
    packages: {
      '': { name: 'install-graph-test', dependencies: imports },
      [`node_modules/${dependency}`]: { version },
    },
  };
  await writeFile(join(root, 'package-lock.json'), JSON.stringify(lock));
  await writeFile(join(packageDir, 'package.json'), JSON.stringify({ name: dependency, version, type: 'module', exports: './index.js' }));
  await writeFile(join(packageDir, 'index.js'), `export const mode = ${JSON.stringify(mode)};\n`);
}

/** A package moves under a recorded test while the graph cannot refresh. */
async function packageMoved() {
  const root = await committedCheckout('variance-select-install-graph-', {
    'package.json': JSON.stringify({ name: 'install-graph-test', private: true, type: 'module', dependencies: imports }),
    'src/work.ts': "export const currentMode = () => 'ok';\n",
    'src/peer.ts': "export const peerMode = () => 'peer';\n",
    [testFile]: `import { expect, test } from 'vitest';
import { currentMode } from './work.js';

test('works with the current dependency', () => expect(currentMode()).toBe('ok'));
`,
    [peerFile]: `import { expect, test } from 'vitest';
import { peerMode } from './peer.js';
test('works without the dependency', () => expect(peerMode()).toBe('peer'));
`,
    'vitest.config.ts': config,
  });
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  const cache = join(root, 'node_modules', '.recording');
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  try {
    await unlink(join(root, 'node_modules'));
    await mkdir(join(root, 'node_modules', dependency), { recursive: true });
    await mkdir(join(root, 'node_modules', '@variance-authority'));
    await Promise.all([
      symlink(join(repository, 'node_modules', 'vitest'), join(root, 'node_modules', 'vitest'), 'dir'),
      symlink(join(repository, 'packages', 'sense'), join(root, 'node_modules', '@variance-authority', 'sense'), 'dir'),
      symlink(join(repository, 'packages', 'cli'), join(root, 'node_modules', '@variance-authority', 'cli'), 'dir'),
    ]);
    await install(root, '1.0.0', 'ok');
    git(root, ['add', 'package-lock.json']);
    git(root, ['commit', '--quiet', '-m', 'lock the install']);
    const beforeImport = git(root, ['rev-parse', 'HEAD']).trim();
    await indexOutput({ cwd: root });
    const unrecorded = await selected(root);
    await run(root);
    await install(root, '1.0.1', 'broken');
    const unimported = await selected(root);
    await install(root, '1.0.0', 'ok');
    await writeFile(join(root, 'src/work.ts'), `import { mode } from '${dependency}';\nexport const currentMode = () => mode;\n`);
    git(root, ['add', 'src/work.ts']);
    git(root, ['commit', '--quiet', '-m', 'import the dependency']);
    await run(root);

    const lock = `${sourceIndexPath(root)}.lock`;
    await indexOutput({ cwd: root });
    await writeFile(join(root, 'src/unseen.ts'), 'export const unseen = true;\n');
    await rm(lock, { force: true });
    await mkdir(lock);
    await install(root, '1.0.1', 'broken');
    const reached = await selected(root);
    await install(root, '1.0.0', 'ok');
    await rm(join(root, 'src/unseen.ts'));
    await rm(lock, { recursive: true });

    git(root, ['checkout', '--quiet', beforeImport]);
    await indexOutput({ cwd: root });
    git(root, ['checkout', '--quiet', 'main']);
    await rm(lock, { force: true });
    await mkdir(lock);
    const unmoved = await selected(root);
    await install(root, '1.0.1', 'broken');
    const stale = await selected(root);
    const gateCache = join(root, 'node_modules', '.gate-recording');
    await cp(cache, gateCache, { recursive: true });
    await rm(lock, { recursive: true });
    const fresh = await selected(root);
    expect(fresh).toMatchObject({
      selected: [expect.objectContaining({ test: testFile })],
      install: { files: [{ file: 'src/work.ts', through: [dependency] }] },
    });
    // The older index holds no importer of the package, so no test runs for it, and the gate names
    // the lockfile and the reason. `fresh` shows what it left.
    const gate = await run(root, [], gateCache);
    expect(gate.stderr).toContain('selected none of 2');
    expect(gate.stderr).toContain('could not be updated to the checkout');
    expect(gate.stderr).toContain('package-lock.json');
    expect(stale).toMatchObject({ ground: 'read', notes: expect.arrayContaining([expect.stringContaining('reach could not be established, so only the tests the older index reaches were selected for it')]) });
    expect(stale).not.toHaveProperty('widened');
    await expect(run(root, [], cache)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("expected 'broken' to be 'ok'") });

    git(root, ['add', 'package-lock.json']);
    git(root, ['commit', '--quiet', '-m', 'change the install']);
    await run(root, [peerFile]);
    await indexOutput({ cwd: root });
    await appendFile(join(root, 'src/work.ts'), '// A source change that the published graph has not seen.\n');
    await rm(lock, { force: true });
    await mkdir(lock);
    const mixed = await selected(root);
    expect(mixed).toMatchObject({
      skip: [peerFile],
      install: { files: [{ file: 'src/work.ts', through: [dependency] }] },
      notes: expect.arrayContaining([expect.stringContaining('so only the tests the older index reaches were selected for it')]),
    });
    return {
      'no recording': unrecorded,
      'current graph without an importer': unimported,
      'old graph with no package bump': unmoved,
      'old graph with a package bump': stale,
      'old graph with an importer': reached,
      'current graph with an importer': fresh,
    };
  } finally {
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await rm(root, { recursive: true, force: true });
  }
}

/** A test file's earlier run did not finish its cases. */
async function runUnfinished() {
  const source = `export function square(value: number) {
  return value * value;
}

export function onlyUnrun() {
  return 'base';
}
`;
  const root = await committedCheckout('variance-select-install-partial-', {
    '.gitignore': 'node_modules\n.recording\n',
    'package.json': '{"name":"partial-graph-test","private":true,"type":"module"}\n',
    'src/work.ts': source,
    'src/whole.test.ts': `import { expect, test } from 'vitest';
import { square } from './work.js';
test('recorded witness', () => expect(square(3)).toBe(9));
`,
    [testFile]: `import { expect, test } from 'vitest';
import { square, onlyUnrun } from './work.js';
test('recorded witness', () => expect(square(2)).toBe(4));
test('also checks dependent value', () => expect(onlyUnrun()).toBe('base'));
`,
    'vitest.config.ts': config,
  });
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = join(root, '.recording');
  try {
    await indexOutput({ cwd: root });
    await run(root, ['-t', 'recorded witness']);
    await writeFile(join(root, 'src/work.ts'), source.replace("'base'", "'changed'"));
    const partial = await selected(root);
    expect(partial.skip).toEqual(['src/whole.test.ts']);
    await expect(run(root)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("expected 'changed' to be 'base'") });
    return partial;
  } finally {
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await rm(root, { recursive: true, force: true });
  }
}
