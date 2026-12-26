import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import type { ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { selectSuite } from './select-command.js';
import { unrecordedBy } from './select-fallback.js';
import { moduleOf } from './select-leg-record.fixture.js';
import { indexUpToCheckout, relationsFor } from './source-graph.js';

const place = vi.hoisted(() => ({ isCI: false }));
vi.mock('ci-info', () => ({ get isCI() { return place.isCI; } }));

/**
 * A test file the record does not hold, beside those it does: the imports
 * answer for it alone, and the record keeps its answer for the rest.
 */

const RECORDED = 'test/recorded.test.ts';
const DIRECT = 'test/direct.test.ts';
const THROUGH_SETUP = 'test/through-setup.test.ts';
const READS = 'test/reads.test.ts';
const TYPES = 'test/types.test.ts';
const APART = 'test/apart.test.ts';
const SOURCE = 'export function value(): number {\n  return 1;\n}\nexport type Value = number;\n';

const FILES = {
  'package.json': JSON.stringify({ name: 'fixture', private: true }),
  'src/value.ts': SOURCE,
  'data/table.json': '{}\n',
  'test/setup.ts': "import { value } from '../src/value';\nexport const ready = value();\n",
  [RECORDED]: "import { value } from '../src/value';\nexport const seen = value();\n",
  [DIRECT]: "import { value } from '../src/value';\nexport const seen = value();\n",
  [THROUGH_SETUP]: "import './setup';\nexport const seen = 1;\n",
  [READS]: '/// <depends path="../data/table.json" />\nexport const seen = 1;\n',
  [TYPES]: "import type { Value } from '../src/value';\nexport const seen: Value = 1;\n",
  [APART]: 'export const seen = 1;\n',
};

const HELD: ExecutionNarrowing = { whole: [RECORDED], entered: [], unread: [], stale: [] };

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-select-unrecorded-cache-')));
  vi.spyOn(process.stderr, 'write').mockReturnValue(true);
});

afterEach(() => {
  place.isCI = false;
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('the test files a record does not hold', () => {
  it('runs one that imports a changed file, at the hops the change travelled, and leaves the recorded test to the record', async () => {
    const { reached, left, distances, narrowing } = await unrecorded(['src/value.ts']);

    expect(reached).toEqual([DIRECT, THROUGH_SETUP]);
    expect(distances.map(({ test, hops }) => [test, hops])).toEqual([[DIRECT, 1], [THROUGH_SETUP, 2]]);
    expect(narrowing.incomplete).toEqual([DIRECT, THROUGH_SETUP]);
    expect(narrowing).toMatchObject({ whole: [RECORDED], entered: [] });
    // Neither one that imports nothing changed, nor one that imports only a type.
    expect(left).toEqual([APART, READS, TYPES]);
  });

  it('names the setup file a change came through', async () => {
    const { narrowing } = await unrecorded(['src/value.ts']);

    expect(narrowing.because).toContainEqual({ test: THROUGH_SETUP, via: [{ kind: 'importer', trail: ['src/value.ts', 'test/setup.ts', THROUGH_SETUP] }] });
  });

  it('runs one that names the changed file in a `/// <depends>` line', async () => {
    const { reached, distances } = await unrecorded(['data/table.json']);

    expect(reached).toEqual([READS]);
    expect(distances.map(({ hops }) => hops)).toEqual([1]);
  });

  it('runs one the change itself adds or edits, which nothing imports', async () => {
    const { reached, distances, narrowing } = await unrecorded([APART]);

    expect(reached).toEqual([APART]);
    expect(distances.map(({ hops }) => hops)).toEqual([0]);
    expect(narrowing.because).toEqual([{ test: APART, via: [{ kind: 'precondition', name: APART }] }]);
  });

  it('leaves every one, and the narrowing as it was, when nothing changed', async () => {
    const { reached, left, narrowing } = await unrecorded([]);

    expect(reached).toEqual([]);
    expect(left).toEqual([APART, DIRECT, READS, THROUGH_SETUP, TYPES]);
    expect(narrowing).toBe(HELD);
  });

  async function unrecorded(changed: readonly string[]) {
    const { root } = checkout();
    await indexUpToCheckout(root, false);
    return unrecordedBy(await relationsFor(root, ['.']), changed, HELD);
  }
});

it('answers from the record in CI where no source index was published, building the index in place of refusing', async () => {
  const { root, head } = checkout();
  await writeTestCoverage(testCoverageFile(root), {
    version: 3,
    instrumentation: 'fixture',
    commit: head,
    tests: [{ file: RECORDED, complete: true, preconditions: [] }],
    modules: [moduleOf('src/value.ts', SOURCE, 3, [RECORDED], 'value')],
  });
  writeFileSync(join(root, 'src/value.ts'), SOURCE.replace('1', '2'));
  place.isCI = true;

  const selection = await selectSuite({ root });

  expect(selection.declined).toBeUndefined();
  expect([...selection.whole]).toEqual([RECORDED]);
  expect([...selection.skip].sort()).toEqual([APART, READS, TYPES]);
});

/** {@link FILES} at a commit. */
function checkout(): { root: string; head: string } {
  const root = mkdtempSync(join(tmpdir(), 'va-select-unrecorded-'));
  const git = (...args: readonly string[]) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', ...args], { cwd: root, encoding: 'utf8' }).trim();
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  git('init', '--quiet', '--initial-branch', 'main');
  git('add', '-A');
  git('commit', '--quiet', '-m', 'first');
  return { root, head: git('rev-parse', 'HEAD') };
}
