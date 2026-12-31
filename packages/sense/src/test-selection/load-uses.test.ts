import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { digestString } from '../digest.js';
import { encodeTestCoverage } from './format.js';
import { loadUses, type LoadAsk } from './load-uses.js';

const FILE = 'src/app.ts';
const WAS = "import { make } from './old';\n\nexport const app = make();\n";
const IS = "import { make } from './new';\nexport const app = make();\n";

/** One module two suites recorded, each at its own commit and over its own text. */
describe('the uses of one module in two suites', () => {
  let root: string;
  const records: { readonly snapshot: string }[] = [];

  beforeAll(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), 'variance-load-uses-')));
    const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.invalid', ...args], { cwd: root, encoding: 'utf8' }).trim();
    git('init', '--quiet');
    await mkdir(join(root, 'src'));
    for (const [suite, text] of [['was', WAS], ['is', IS]] as const) {
      await writeFile(join(root, FILE), text);
      git('add', '--', FILE);
      git('commit', '--quiet', '--message', suite);
      const tests = [`src/${suite}.test.ts`];
      const snapshot = join(root, `${suite}.bin`);
      await writeFile(snapshot, encodeTestCoverage({
        version: 3,
        instrumentation: 'fixture-instrumentation',
        commit: git('rev-parse', 'HEAD'),
        tests: tests.map((file) => ({ file, complete: true, preconditions: [] })),
        modules: [{
          file: FILE, sourceDigest: digestString(text), instrumented: true,
          blocks: [{ ordinal: 0, kind: 'module', digest: digestString('module'), name: '', path: 'module', startLine: 1, endLine: 3, source: true, testFiles: tests, loadedBy: tests }],
        }],
      }));
      records.push({ snapshot });
    }
  });

  afterAll(() => rm(root, { recursive: true, force: true }));

  const ask = (extra: Partial<LoadAsk> = {}) => loadUses(root, { records, harness: [], ...extra });

  it('keeps two uses of one name apart when the texts import it from two modules', () => {
    expect(ask().uses).toEqual([
      { file: FILE, line: 2, name: 'make', kind: 'call', from: './new', testFiles: 1 },
      { file: FILE, line: 3, name: 'make', kind: 'call', from: './old', testFiles: 1 },
    ]);
  });

  it('does not say that the setup loaded nothing when the source tree holds none of its files', () => {
    const loads = ask({ harness: ['src/setup.ts'], reaches: (entries, files) => (entries.includes('src/setup.ts') ? null : files.map(() => true)) });

    expect(loads).not.toHaveProperty('setup');
    expect(loads.uses).toHaveLength(2);
  });

  it('names no unplaced test file when the setup reaches no module that used anything at load', () => {
    const loads = ask({ harness: ['src/setup.ts'], reaches: (_, files) => files.map(() => false) });

    expect(loads).toMatchObject({ setup: [], unplaced: [] });
    expect(loads.uses).toHaveLength(2);
  });

  it('lists nothing under the setup when no test rests on a setup file', () => {
    expect(ask({ reaches: () => null }).setup).toEqual([]);
  });

  it('says it could not read a file whose text has a region the record does not hold', async () => {
    const snapshot = join(root, 'cut-otherwise.bin');
    const tests = ['src/is.test.ts'];
    await writeFile(snapshot, encodeTestCoverage({
      version: 3,
      instrumentation: 'fixture-instrumentation',
      tests: tests.map((file) => ({ file, complete: true, preconditions: [] })),
      modules: [{
        file: FILE, sourceDigest: digestString(IS), instrumented: true,
        blocks: [{ ordinal: 0, kind: 'module', digest: digestString('module'), name: '', path: 'cut-otherwise', startLine: 1, endLine: 2, source: true, testFiles: tests, loadedBy: tests }],
      }],
    }));

    expect(ask({ records: [{ snapshot }] })).toEqual({
      uses: [], unread: [{ file: FILE, why: 'its text has a region the record does not hold' }], unplaced: [],
    });
  });

  it('names no use of a file that is a test in another suite', async () => {
    const snapshot = join(root, 'names-it-a-test.bin');
    await writeFile(snapshot, encodeTestCoverage({
      version: 3,
      instrumentation: 'fixture-instrumentation',
      tests: [{ file: FILE, complete: true, preconditions: [] }],
      modules: [],
    }));

    expect(ask({ records: [...records, { snapshot }] }).uses).toEqual([]);
  });
});
