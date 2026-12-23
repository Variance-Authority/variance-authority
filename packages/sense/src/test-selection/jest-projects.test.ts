import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import journalNames from './jest-journal-name.cjs';
import journalFormat from './journal-format.cjs';
import { configuredProject, describedProject, journalsOf, oneTestPerFile, projectNamed, readProjectJournals } from './jest-projects.js';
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
  const takes = (config: object, path: string): boolean => configuredProject(describedProject({ rootDir: '/repo/', ...config })).takes(path);

  it('takes the files its patterns match under its own root, and none it ignores', () => {
    const config = { testMatch: ['<rootDir>/test/*.case.ts'], testPathIgnorePatterns: ['<rootDir>/test/slow'] };
    expect(takes(config, '/repo/test/a.case.ts')).toBe(true);
    expect(takes(config, '/repo/elsewhere/a.case.ts')).toBe(false);
    expect(takes(config, '/repo/test/slow.case.ts')).toBe(false);
  });

  it('takes a file its pattern reaches above its root', () => {
    const config = { rootDir: '/repo/pk/a', roots: ['<rootDir>/../..'], testMatch: ['<rootDir>/../../test/*.case.ts'] };
    expect(takes(config, '/repo/test/a.case.ts')).toBe(true);
    expect(takes(config, '/repo/pk/test/a.case.ts')).toBe(false);
  });

  it('takes no file outside its roots, which are its root unless it sets them', () => {
    expect(takes({ rootDir: '/repo/pk/a' }, '/repo/pk/a/x.test.ts')).toBe(true);
    expect(takes({ rootDir: '/repo/pk/a' }, '/repo/pk/ab/x.test.ts')).toBe(false);
    expect(takes({ rootDir: '/repo/pk/a', preset: 'ours' }, '/repo/pk/b/x.test.ts')).toBe(false);
    expect(takes({ roots: ['<rootDir>/unit'] }, '/repo/unit/x.test.ts')).toBe(true);
    expect(takes({ roots: ['<rootDir>/unit'] }, '/repo/web/x.test.ts')).toBe(false);
  });

  it.each([
    [{ testRegex: 'case' }, '/repo/a.case.ts', '/repo/a.test.ts'],
    [{}, '/repo/a.test.ts', '/repo/a.case.ts'],
  ])('reads %j as Jest does', (config, taken, left) => {
    expect(takes(config, taken)).toBe(true);
    expect(takes(config, left)).toBe(false);
  });

  it('takes every file where a preset may hold its patterns', () => {
    expect(takes({ preset: 'ours' }, '/repo/a.case.ts')).toBe(true);
  });
});
