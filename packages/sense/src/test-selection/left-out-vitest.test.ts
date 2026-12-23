import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { SOURCE, forgetThePage, inRoot, twoCases } from './__fixtures__/browser-page.js';
import { moduleId } from './captured-modules.js';
import { readTestCoverage } from './coverage-snapshot.js';
import { recordExecution } from './journal.js';
import journalFormat from './journal-format.cjs';
import { runOf } from './selection-run.js';
import { withTestSelection } from './vitest.js';

// The plugin is handed the projects Vitest holds, as Vitest hands them over:
// a project a filter dropped is not among them.

const SPEC = 'price.test.ts';

interface Plugin {
  readonly name: string;
  configResolved(config: object): void;
  configureVitest(context: object): void;
  readonly transform: { handler(code: string, file: string): unknown };
}

/**
 * Whether `SPEC`, held with a case in `desktop` and in each of `others`, is
 * whole after Vitest ran it in `desktop` alone.
 */
async function wholeAfterDesktop(
  vitestHolds: readonly string[],
  filter: readonly string[],
  others: readonly (string | undefined)[] = ['mobile'],
) {
  let whole: boolean | undefined;
  await inRoot(async (root) => {
    const coverageFile = resolve(root, 'coverage.bin');
    const spec = resolve(root, SPEC);
    const page = twoCases(root);
    await page.write();
    await writeFile(spec, '');
    const entered = [{ project: 'desktop', journal: page.plain }, ...others.map((project) => ({ project, journal: page.premium }))];
    await recordExecution({
      root,
      cacheRoot: resolve(root, 'cache'),
      coverageFile,
      subjects: entered.map(({ journal }) => ({ owner: SPEC, journal, complete: true })),
      cases: entered.map(({ project, journal }) => ({ file: SPEC, name: 'pays', id: project ?? 'unnamed', ...(project === undefined ? {} : { project }), journal, stopped: false })),
    });

    const config = withTestSelection({}, { root, coverageFile, placement: 'before-transforms' });
    const plugin = (config.plugins as unknown as Plugin[]).find(({ name }) => name === 'variance-authority:test-selection')!;
    const project = { config: { globalSetup: [] } };
    plugin.configResolved({ configFile: undefined, configFileDependencies: [], root });
    plugin.configureVitest({
      vitest: {
        config: { reporters: [], project: filter },
        projects: vitestHolds.map((name) => ({ name, globTestFiles: async () => ({ testFiles: [spec] }) })),
      },
      project,
    });
    plugin.transform.handler(SOURCE, resolve(root, 'price.js'));
    const { runDirectory } = runOf(coverageFile)!;
    await mkdir(runDirectory, { recursive: true });
    await writeFile(
      resolve(runDirectory, 'desktop.va'),
      journalFormat.encodeJournal(spec, new Map([[moduleId('price.js', SOURCE), new Uint32Array([1])]])),
    );
    const reporter = (config.test!.reporters as unknown as { onFinished(files: readonly object[]): Promise<void> }[]).at(-1)!;
    await reporter.onFinished([{ filepath: spec, projectName: 'desktop', result: { state: 'pass' }, tasks: [{ name: 'pays', type: 'test', result: { state: 'pass' } }] }]);
    whole = (await readTestCoverage(coverageFile)).tests.find(({ file }) => file === SPEC)?.complete;
  });
  return whole;
}

describe('a Vitest run of one of the two projects a file is recorded in', () => {
  afterEach(forgetThePage);

  it('leaves the file incomplete when Vitest holds the other and did not run it there', async () => {
    expect(await wholeAfterDesktop(['desktop', 'mobile'], [])).toBe(false);
  });

  it('leaves the file incomplete when a filter dropped the other', async () => {
    expect(await wholeAfterDesktop(['desktop'], ['desktop'])).toBe(false);
  });

  it('leaves the file incomplete when a filter dropped a project without a name', async () => {
    expect(await wholeAfterDesktop(['desktop'], ['desktop'], [undefined])).toBe(false);
  });

  it('records the file whole under a filter when the record holds the kept project alone', async () => {
    expect(await wholeAfterDesktop(['desktop'], ['desktop'], [])).toBe(true);
  });

  it('records the file whole when the configuration has no other and no filter is on', async () => {
    expect(await wholeAfterDesktop(['desktop'], [])).toBe(true);
  });
});
