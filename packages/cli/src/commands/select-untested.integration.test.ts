import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { digestString } from '@variance-authority/core/format';
import { landRun } from '@variance-authority/sense/landing';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { kept, selectedLines } from '@variance-authority/sense/suites';
import { git } from './mainline-fixture.js';
import { selectSuite } from './select-command.js';
import { indexedAt, recordOfRun, recordedAt } from './select-evidence.fixture.js';
import type { SuiteRequest } from './select-suite.js';
import { DEV, scratch, written } from './select-tested.fixture.js';

/**
 * What a run says when it keeps no test: an edit no recorded test entered is
 * named with the command that lists its lines, and an edit that changes
 * nothing at run time, or whose tests run elsewhere, is not.
 */

const SOURCE = 'src/discount.ts';
/** In the checkout, and loaded by no recorded test. */
const UNLOADED = 'src/rate.ts';
const TEST = 'test/discount.test.ts';
const TEXT = `export function discountFor(total: number, code?: string): number {
  if (code === undefined) return 0;
  if (code === 'HALF') return total / 2;
  return 1;
}

export function label(): string {
  return 'off';
}

export const RATE = 3;
`;

const TEST_TEXT = `import { discountFor } from '../${SOURCE.replace('.ts', '')}';\nit('halves', () => [discountFor(1), discountFor(1, 'HALF')]);\n`;

const home = scratch();

/** What a run of the one test over the checkout as it is holds: every branch of `discountFor` entered but the last. */
function run(root: string, commit: string, start: number) {
  const held = recordOfRun(root, commit, [{
    test: { file: TEST, complete: true, start, preconditions: [{ name: TEST, digest: digestString(TEST_TEXT) }] },
    entered: { [SOURCE]: ['discountFor'] },
  }]);
  return {
    ...held,
    modules: held.modules.map((module) => ({
      ...module,
      blocks: module.blocks.map((block) => (block.startLine === 4 ? { ...block, testFiles: [] } : block)),
    })),
  };
}

/** A checkout whose one test entered every branch of `discountFor` but the last, and the commit it was recorded at. */
async function recorded(): Promise<{ readonly root: string; readonly commit: string }> {
  // Beside the cache, not over it: a cache inside the checkout is a changed file.
  const root = join(home(), 'checkout');
  const commit = await indexedAt(root, 'current', {
    'package.json': '{"name":"root"}\n',
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
    [SOURCE]: TEXT,
    [UNLOADED]: 'export const rate = () => 1;\n',
    [TEST]: TEST_TEXT,
  }, { 'README.md': 'later\n' });
  const { tests, modules } = run(root, commit, 0);
  await recordedAt(root, commit, tests, modules);
  return { root, commit };
}

/** What the runner's seam prints for the edit, having collected the one test. */
async function said(root: string, text: string, asked: Partial<SuiteRequest> = {}, file = SOURCE): Promise<string> {
  await written(root, { [file]: text });
  const selection = await selectSuite({ root, suite: 'unit', ...asked });
  expect(kept(selection, [TEST])).toEqual([]);
  return selectedLines(selection, [TEST]).join('\n');
}

describe('a run that keeps no test', () => {
  it('names the changed file no recorded test entered, and the command that lists its lines', async () => {
    const { root, commit } = await recorded();

    const lines = await said(root, TEXT.replace('return 1', 'return 2'));

    expect(lines).toContain('the change reached none of them');
    expect(lines).toContain(
      `this suite's record holds no test that entered the change to ${SOURCE}: \`variance covering --since ${commit.slice(0, 12)}\` lists the lines no test covers`,
    );
  });

  it('names nothing when the edit changes nothing at run time', async () => {
    const { root } = await recorded();

    const lines = await said(root, TEXT.replace('return 1;', 'return 1; // nothing off'));

    expect(lines).toContain('the change reached none of them');
    expect(lines).not.toContain('holds no test that entered');
  });

  it.each([['a file no recorded test loaded', UNLOADED], ['a new file', 'src/new.ts']])('names nothing for %s, whose lines the record cannot list', async (_what, file) => {
    const { root } = await recorded();

    const lines = await said(root, 'export const rate = () => 2;\n', {}, file);

    expect(lines).toContain('the change reached none of them');
    expect(lines).not.toContain('holds no test that entered');
  });

  it('names nothing when the tests that entered the edit are left for a later run', async () => {
    const { root } = await recorded();

    const lines = await said(root, TEXT.replace('total / 2', 'total / 3'), { atDistance: { from: 5, to: Number.MAX_SAFE_INTEGER } });

    expect(lines).toContain('1 test file is left for a later run');
    expect(lines).not.toContain('holds no test that entered');
  });

  it('names nothing when `--ran-at` skips the tests that entered the edit', async () => {
    const { root, commit } = await recorded();
    const edited = TEXT.replace('total / 2', 'total / 3');
    await written(root, { [SOURCE]: edited });
    await git(root, ...DEV, 'commit', '--quiet', '-am', 'edited');

    const lines = await said(root, edited, { since: commit, ranAt: await git(root, 'rev-parse', 'HEAD') });

    expect(lines).toContain('HEAD\'s tree is the tree');
    expect(lines).not.toContain('holds no test that entered');
  });

  it('names the file beside a file git does not track yet', async () => {
    const { root } = await recorded();
    await written(root, { 'notes.md': 'hello\n', 'src/new.ts': 'export const fresh = 1;\n' });

    expect(await said(root, TEXT.replace('return 1', 'return 2'))).toContain(`holds no test that entered the change to ${SOURCE}:`);
  });

  it('selects the same tests, for the same reasons, where a file is named', async () => {
    const { root } = await recorded();
    await written(root, { [SOURCE]: TEXT.replace('return 1', 'return 2') });

    const { reading, skip, whole } = await selectSuite({ root, suite: 'unit' });

    expect([...skip]).toEqual([TEST]);
    expect([...whole]).toEqual([TEST]);
    expect(reading).toMatchObject({ skip: [TEST], causes: [], incomplete: [], recorded: { whole: 1, entered: 0 }, unentered: [SOURCE] });
    expect(reading.because).toBe(
      'skipping 1 of 1 test file recorded whole: none covered a changed line; a test file this record does not hold runs when it imports a changed file',
    );
  });

  it('names nothing for a module-level value no test reads, since the tests that loaded the file entered it', async () => {
    const { root } = await recorded();

    const lines = await said(root, TEXT.replace('RATE = 3', 'RATE = 4'));

    expect(lines).toContain('the change reached none of them');
    expect(lines).not.toContain('holds no test that entered');
  });

  it('names the file again after a run of the whole suite over an edit no test entered', async () => {
    const { root, commit } = await recorded();
    const edited = TEXT.replace('return 1', 'return 2');
    await written(root, { [SOURCE]: edited });
    await landRun(testCoverageFile(root, { suite: 'unit' }), run(root, commit, Date.now() + 1_000), root);

    expect(await said(root, edited)).toContain(`holds no test that entered the change to ${SOURCE}`);
  });

  describe('once the test that entered an edit has run over it', () => {
    const EDITED = TEXT.replace('total / 2', 'total / 3');

    /** The checkout, after the edit's own test ran and landed. */
    async function ran(): Promise<{ readonly root: string; readonly commit: string }> {
      const { root, commit } = await recorded();
      await written(root, { [SOURCE]: EDITED });
      expect(kept(await selectSuite({ root, suite: 'unit' }), [TEST])).toEqual([TEST]);
      // After the edit, as a real run starts.
      await landRun(testCoverageFile(root, { suite: 'unit' }), run(root, commit, Date.now() + 1_000), root);
      return { root, commit };
    }

    it('names nothing on the next run', async () => {
      const { root } = await ran();

      const lines = await said(root, EDITED);

      expect(lines).toContain('the change reached none of them');
      expect(lines).not.toContain('holds no test that entered');
    });

    it.each([
      ['a comment is added to a function no test enters', EDITED.replace("'off';", "'off'; // for the badge")],
      ['a function no test enters is edited too', EDITED.replace("'off'", "'sale'")],
    ])('names nothing when %s, since a recorded test entered the change', async (_what, text) => {
      const { root } = await ran();

      const lines = await said(root, text);

      expect(lines).toContain('the change reached none of them');
      expect(lines).not.toContain('holds no test that entered');
    });

    it('names the file when the edit is replaced by one to the branch no test enters', async () => {
      const { root } = await ran();

      expect(await said(root, TEXT.replace('return 1', 'return 2'))).toContain(`holds no test that entered the change to ${SOURCE}`);
    });
  });
});
