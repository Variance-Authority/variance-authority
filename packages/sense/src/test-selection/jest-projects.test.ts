import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import journalNames from './jest-journal-name.cjs';
import journalFormat from './journal-format.cjs';
import { configuredProjects, describedProject, journalsOf, oneTestPerFile, projectNamed, readProjectJournals, type ResolvedProject } from './jest-projects.js';
import type { CoverageTest } from './coverage.js';

const file = 'test/greet.case.ts';

describe('one row for a file several Jest projects ran', () => {
  it('is whole only where every project was', () => {
    const merged = oneTestPerFile([
      { file, complete: true, preconditions: [] },
      { file, complete: false, preconditions: [] },
    ]);
    expect(merged).toEqual([{ file, complete: false, preconditions: [] }]);
  });

  it('holds each project\'s preconditions once, by name', () => {
    const merged = oneTestPerFile([
      { file, complete: true, preconditions: [{ name: file, digest: 'a' }, { name: 'jest.setup.ts', digest: 'b' }] },
      { file, complete: true, preconditions: [{ name: file, digest: 'a' }, { name: 'dom.setup.ts', digest: 'c' }] },
    ]);
    expect(merged[0]?.preconditions).toEqual([
      { name: file, digest: 'a' },
      { name: 'jest.setup.ts', digest: 'b' },
      { name: 'dom.setup.ts', digest: 'c' },
    ]);
  });

  it('costs the sum of what each project spent, unknown where one did not say', () => {
    const timed: CoverageTest = { file, complete: true, preconditions: [], duration: 40 };
    expect(oneTestPerFile([timed, { ...timed, duration: 2 }])[0]?.duration).toBe(42);
    expect(oneTestPerFile([timed, { file, complete: true, preconditions: [] }])[0]).not.toHaveProperty('duration');
  });

  it('spends in each phase what both projects spent there, unknown where one did not say', () => {
    const merged = oneTestPerFile([
      { file, complete: true, preconditions: [], phases: { environment: 3, setup: 4, collect: 100, cases: 10 } },
      { file, complete: true, preconditions: [], phases: { environment: 2, collect: 50, cases: 5 } },
    ]);
    expect(merged[0]?.phases).toEqual({ environment: 5, collect: 150, cases: 15 });
  });

  it('leaves a file one project ran as it was', () => {
    const other: CoverageTest = { file: 'test/other.case.ts', complete: true, preconditions: [], duration: 3 };
    expect(oneTestPerFile([{ file, complete: false, preconditions: [] }, other])).toEqual([
      { file, complete: false, preconditions: [] },
      other,
    ]);
  });
});

describe('the journals of a Jest run directory', () => {
  let directory: string;

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'variance-authority-jest-projects-'));
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it('each carry the project whose sandbox wrote them', async () => {
    await writeFile(join(directory, journalNames.journalName('1-a', 'runs')), journalFormat.encodeJournal('/r/test/a.ts', new Map()));
    await writeFile(join(directory, journalNames.journalName('1-b', undefined)), journalFormat.encodeJournal('/r/test/b.ts', new Map()));
    const read = await readProjectJournals(directory);
    expect(read.journals.map((bytes, at) => [journalFormat.decodeJournal(bytes).testFile, read.projects[at]])).toEqual([
      ['/r/test/a.ts', 'runs'],
      ['/r/test/b.ts', undefined],
    ]);
  });

  it('give a result only its own project\'s, and none where that project wrote none', () => {
    const journal = { index: 0, test: 'test/a.ts', modules: new Uint32Array(), placed: true };
    expect(journalsOf([journal], ['runs'], projectNamed('runs'))).toEqual([journal]);
    expect(journalsOf([journal], ['runs'], projectNamed({ name: 'skips', color: 'blue' }))).toEqual([]);
    expect(journalsOf([journal], ['runs'], projectNamed(undefined))).toEqual([]);
  });
});

describe('a project of the configuration', () => {
  let root: string;

  beforeEach(async () => {
    root = await realpath(await mkdtemp(join(tmpdir(), 'variance-jest-projects-')));
    await Promise.all(['pk/a', 'test'].map((at) => mkdir(join(root, at), { recursive: true })));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  /** Whether the project takes `file`, asked of the Jest found from `from`: this package's own, unless a case says. */
  const takes = async (config: object, file: string, from = import.meta.dirname, ran: readonly ResolvedProject[] = []): Promise<boolean> => {
    const [project] = await configuredProjects(from, [describedProject({ rootDir: root, ...config })], ran);
    return project!.takes(join(root, file));
  };

  it('takes the files its patterns match, and none it ignores', async () => {
    const config = { testMatch: ['<rootDir>/test/*.case.ts'], testPathIgnorePatterns: ['<rootDir>/test/slow'] };
    expect(await takes(config, 'test/a.case.ts')).toBe(true);
    expect(await takes(config, 'elsewhere/a.case.ts')).toBe(false);
    expect(await takes(config, 'test/slow.case.ts')).toBe(false);
  });

  it('takes by the patterns Jest has where it writes none', async () => {
    expect(await takes({}, 'a.test.ts')).toBe(true);
    expect(await takes({}, 'a.case.ts')).toBe(false);
  });

  it('takes a file outside its root where its roots reach it', async () => {
    const own = { rootDir: join(root, 'pk/a') };
    expect(await takes(own, 'x.test.ts')).toBe(false);
    expect(await takes({ ...own, roots: ['<rootDir>/../..'] }, 'x.test.ts')).toBe(true);
  });

  it('takes by the roots and patterns its preset holds', async () => {
    await writeFile(join(root, 'pk/a/ours.cjs'), "module.exports = { roots: ['<rootDir>/../../test'], testMatch: ['**/*.case.ts'] };");
    const config = { rootDir: join(root, 'pk/a'), preset: './ours.cjs' };
    expect(await takes(config, 'test/a.case.ts')).toBe(true);
    expect(await takes(config, 'test/a.test.ts')).toBe(false);
    expect(await takes(config, 'pk/a/a.case.ts')).toBe(false);
  });

  it('takes every file where Jest does not say', async () => {
    expect(await takes({ preset: './missing.cjs' }, 'a.case.ts')).toBe(true);
    expect(await takes({}, 'a.case.ts', root)).toBe(true);
  });

  it('takes every file where a project ran by other patterns than its configuration says', async () => {
    const ranBy = (testMatch: string): ResolvedProject => ({
      rootDir: root, roots: [root], testMatch: [testMatch], testRegex: [], testPathIgnorePatterns: ['/node_modules/'],
    });
    const config = { testMatch: ['**/*.case.ts'] };
    expect(await takes(config, 'a.test.ts', undefined, [ranBy('**/*.case.ts')])).toBe(false);
    expect(await takes(config, 'a.test.ts', undefined, [ranBy('**/*.test.ts')])).toBe(true);
  });
});
