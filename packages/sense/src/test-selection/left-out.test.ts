import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { PLAIN_LINE, PREMIUM_LINE, diffAt, forgetThePage, inRoot, twoCases } from './__fixtures__/browser-page.js';
import { readCommitRuns } from './commit-runs-read.js';
import { readTestCoverage } from './coverage-snapshot.js';
import { selectTestFiles } from './file-readers.js';
import { recordExecution } from './journal.js';
import { projectsLeftOut, withHeldProjects } from './left-out.js';

// A runner's projects run one file as separate cases, and a run of one of them
// sees nothing of the others. `desktop` enters the plain branch of the module
// and `mobile` the premium one.

const SPEC = 'e2e/price.spec.ts';
const OTHER = 'e2e/other.spec.ts';
type Project = 'desktop' | 'mobile';

/** One run of `file` in `projects`, which names a case in each unless `named` is false. */
interface Recorded {
  readonly file?: string;
  readonly projects: readonly Project[];
  readonly named?: boolean;
  readonly leftOut?: readonly Project[];
  /** Whether the run also names a case of `OTHER`. */
  readonly beside?: true;
}

/** Whether the record holds `SPEC` whole after `runs`, and which branches select it. */
async function after(...runs: readonly Recorded[]) {
  let answer: { readonly whole: boolean | undefined; readonly plain: boolean; readonly premium: boolean } | undefined;
  await inRoot(async (root) => {
    const coverageFile = resolve(root, 'coverage.bin');
    const page = twoCases(root);
    await page.write();
    // A case whose file is gone from the checkout is retired, so the files are there.
    await mkdir(resolve(root, 'e2e'));
    await Promise.all([SPEC, OTHER].map((file) => writeFile(resolve(root, file), '')));
    for (const { file = SPEC, projects, named = true, leftOut, beside } of runs) {
      const entered = projects.map((project) => ({ project, journal: project === 'desktop' ? page.plain : page.premium }));
      const cases = [
        ...(named ? entered.map(({ project, journal }) => ({ file, name: 'pays', id: project, project, journal, stopped: false })) : []),
        ...(beside ? [{ file: OTHER, name: 'pays', id: 'beside', journal: page.plain, stopped: false }] : []),
      ];
      await recordExecution({
        root,
        cacheRoot: resolve(root, 'cache'),
        coverageFile,
        subjects: [...entered.map(({ journal }) => ({ owner: file, journal, complete: true })), ...(beside ? [{ owner: OTHER, journal: page.plain, complete: true }] : [])],
        ...(cases.length === 0 ? {} : { cases }),
        ...(leftOut === undefined ? {} : { leftOut: new Map([[file, leftOut]]) }),
      });
    }
    const selects = async (line: number) => (await selectTestFiles(coverageFile, diffAt('price.js', line))).includes(SPEC);
    const { tests } = await readTestCoverage(coverageFile);
    answer = { whole: tests.find((test) => test.file === SPEC)?.complete, plain: await selects(PLAIN_LINE), premium: await selects(PREMIUM_LINE) };
  });
  return answer;
}

describe('a run that left a project of a file out', () => {
  afterEach(forgetThePage);

  it('does not retire what the record holds of that project', async () => {
    expect(await after({ projects: ['desktop', 'mobile'] }, { projects: ['desktop'], leftOut: ['mobile'] }))
      .toEqual({ whole: false, plain: true, premium: true });
  });

  it('is whole again once every project ran', async () => {
    expect(await after(
      { projects: ['desktop', 'mobile'] },
      { projects: ['desktop'], leftOut: ['mobile'] },
      { projects: ['desktop', 'mobile'] },
    )).toMatchObject({ whole: true });
  });

  it('is whole in a record that project never wrote to', async () => {
    const alone = { projects: ['desktop'], leftOut: ['mobile'] } as const;

    expect(await after(alone, alone)).toEqual({ whole: true, plain: true, premium: false });
  });

  it('is whole where the record holds that project for other files alone', async () => {
    expect(await after({ file: OTHER, projects: ['desktop', 'mobile'] }, { projects: ['desktop'], leftOut: ['mobile'] }))
      .toMatchObject({ whole: true });
    expect(await after({ projects: ['desktop'] }, { file: OTHER, projects: ['mobile'] }, { projects: ['desktop'], leftOut: ['mobile'] }))
      .toMatchObject({ whole: true });
  });

  it('cannot tell whose crossings a file without cases has, though the record names the cases of another', async () => {
    expect(await after(
      { projects: ['desktop', 'mobile'], named: false, beside: true },
      { projects: ['desktop'], named: false, leftOut: ['mobile'] },
    )).toEqual({ whole: false, plain: true, premium: true });
  });

  it.each([
    { held: 'cases', run: 'none', first: true, second: false },
    { held: 'no case', run: 'cases', first: false, second: true },
  ])('cannot tell whose crossings the record has when it holds $held and the run names $run', async ({ first, second }) => {
    expect(await after(
      { projects: ['desktop', 'mobile'], named: first },
      { projects: ['desktop'], named: second, leftOut: ['mobile'] },
    )).toEqual({ whole: false, plain: true, premium: true });
  });
});

describe('a run of part of the suite', () => {
  afterEach(forgetThePage);

  it.each([
    { left: 'a project of a file it ran', leftOut: ['mobile'], part: undefined },
    { left: 'only other files', leftOut: undefined, part: true },
  ])('says so of the record when it left out $left: $part', async ({ leftOut, part }) => {
    await inRoot(async (root) => {
      const coverageFile = resolve(root, 'coverage.bin');
      const page = twoCases(root);
      await page.write();
      await recordExecution({
        root,
        cacheRoot: resolve(root, 'cache'),
        coverageFile,
        subjects: [{ owner: SPEC, journal: page.plain, complete: true }],
        part: true,
        ...(leftOut === undefined ? {} : { leftOut: new Map([[SPEC, leftOut]]) }),
      });
      expect((await readCommitRuns(coverageFile))?.part).toBe(part);
    });
  });
});

describe('the projects a run left out', () => {
  const project = (name: string, ...files: readonly string[]) => ({ name, takes: (file: string) => files.includes(file) });
  const file = '/repo/a.test.ts';

  it('are those that take a file the run finished and did not run it', () => {
    expect(projectsLeftOut([project('desktop', file), project('mobile', file), project('elsewhere')], [{ filepath: file, project: 'desktop' }]))
      .toEqual(new Map([[file, ['mobile']]]));
  });

  it('are named where any project of that name takes the file', () => {
    expect(projectsLeftOut([project('mobile', file), project('mobile')], [{ filepath: file, project: 'desktop' }]))
      .toEqual(new Map([[file, ['mobile']]]));
  });

  it('are none for a file the run did not finish, or every project ran', () => {
    expect(projectsLeftOut([project('desktop', file), project('', file, '/repo/b.test.ts')], [{ filepath: file, project: 'desktop' }, { filepath: file, project: '' }]))
      .toEqual(new Map());
  });
});

describe('the projects known where the runner dropped some', () => {
  const cases = [
    { id: '|mobile| test/a.test.ts > pays', file: 'test/a.test.ts' },
    { id: '|desktop| test/b.test.ts > pays', file: 'test/b.test.ts' },
  ];

  it('are also those the record names, each taking the files it has a case in', () => {
    const [mobile, ...rest] = withHeldProjects([], cases.slice(0, 1));

    expect(rest).toEqual([]);
    expect(mobile?.name).toBe('mobile');
    expect(mobile?.takes('test/a.test.ts')).toBe(true);
    expect(mobile?.takes('test/b.test.ts')).toBe(false);
  });

  it('take what the runner says they take where it kept them, whatever the record holds', () => {
    const desktop = { name: 'desktop', takes: () => false };
    const known = withHeldProjects([desktop], cases);

    expect(known.map(({ name }) => name)).toEqual(['desktop', 'mobile']);
    expect(known[0]).toBe(desktop);
  });
});
