import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createContext, runInContext } from 'node:vm';
import { afterEach, describe, expect, it } from 'vitest';
import {
  EXECUTION_GLOBAL,
  executionCollectorSource,
  testSelectionProbes,
  preconditionOf,
  recordExecution,
  type ExecutionJournal,
} from './journal.js';
import { withoutCollectorImport } from './collector-import.js';
import { readTestCoverage } from './coverage-snapshot.js';
import { selectTestFiles } from './file-readers.js';
import {
  INITIALIZING,
  LABEL_PLAIN_LINE,
  LABEL_PREMIUM_LINE,
  LATER_PLAIN_LINE,
  PLAIN_LINE,
  PREMIUM_LINE,
  SOURCE,
  checkout,
  diffAt,
  evaluate,
  forgetThePage,
  inRoot,
} from './__fixtures__/browser-page.js';
import { inTurn, TURNS_TEST_TIMEOUT_MS } from './__fixtures__/lock-turns.js';

afterEach(forgetThePage);

describe('a browser run records what it executed', () => {
  it('selects the subject that took the branch and leaves the other one out', async () => {
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;

      const realm = evaluate(transformed.code);
      realm.price(20);
      const premium: ExecutionJournal = realm.collector.drain();
      realm.price(1);
      const plain: ExecutionJournal = realm.collector.drain();

      const recorded = await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [
          { owner: 'story:price--premium', journal: premium },
          { owner: 'story:price--plain', journal: plain },
        ],
      });
      expect(recorded).toMatchObject({ recorded: true, subjects: 2 });

      expect(await selectTestFiles(coverageFile, diffAt('price.js', PREMIUM_LINE))).toEqual([
        'story:price--premium',
      ]);
      expect(await selectTestFiles(coverageFile, diffAt('price.js', PLAIN_LINE))).toEqual([
        'story:price--plain',
      ]);
    });
  });

  it('drains what a page ran when a second bundle brought its own collector', async () => {
    // An application and a widget built apart each hoist a collector into one
    // page. The second finds the first's root and defers to it, so its probes
    // write there; had it also replaced the drain, the driver would read a
    // bucket nothing writes to, and a page that ran both would report neither.
    await inRoot(async (root) => {
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');
      const transformed = testSelectionProbes({ root })
        .transform.handler(SOURCE, module)!;

      // Each collector is a module of its own bundle, so each gets a scope.
      const page = createContext({});
      const collector = `{${executionCollectorSource()}}`;
      runInContext(collector, page);
      runInContext(withoutCollectorImport(transformed.code), page);
      runInContext(collector, page);
      runInContext('__browser_test_price(20)', page);

      const journal = JSON.parse(
        runInContext(`JSON.stringify(globalThis[${JSON.stringify(EXECUTION_GLOBAL)}].drain())`, page),
      ) as ExecutionJournal;
      expect(journal.modules).toHaveLength(1);
      expect(journal.modules[0]!.hits.length).toBeGreaterThan(0);
    });
  });

  it('charges every drain of a reused page under the loads recipe with the modules the page already loaded', async () => {
    // A page reused between stories evaluates a module once, so its mark runs
    // for the first story alone; a later story that imports it runs nothing.
    await inRoot(async (root) => {
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');
      const transformed = testSelectionProbes({ root, mode: 'loads' }).transform.handler(SOURCE, module)!;

      const page = createContext({});
      runInContext(`{${executionCollectorSource('loads')}}`, page);
      runInContext(withoutCollectorImport(transformed.code), page);
      const files = (call: string) =>
        (JSON.parse(runInContext(`JSON.stringify(globalThis[${JSON.stringify(EXECUTION_GLOBAL)}].${call}() ?? null)`, page)) as ExecutionJournal | null)?.modules.map((entry) => entry.id.split('@')[0]);

      expect(files('drain')).toEqual(['price.js']);
      expect(files('drain')).toEqual(['price.js']);
      files('reset');
      expect(files('drain')).toEqual(['price.js']);
    });
  });

  it('records one row for a subject the run read twice', async () => {
    // A subject that is not trusted on the first read is read again, so an
    // unstable or changed one reaches the recorder twice under one owner. The
    // format interns rows by file, and two rows for one owner is the duplicate
    // it refuses — a refusal that used to reach the caller as a crash on every
    // run after the first, which is the only kind that has baselines to differ
    // from. The two reads are one observation, and their crossings union.
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;

      const realm = evaluate(transformed.code);
      realm.price(20);
      const first = realm.collector.drain();
      realm.price(1);
      const again = realm.collector.drain();

      const recorded = await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [
          { owner: 'story:price--only', journal: first },
          { owner: 'story:price--only', journal: again },
        ],
      });
      expect(recorded).toMatchObject({ recorded: true, subjects: 1 });

      const coverage = await readTestCoverage(coverageFile);
      expect(coverage.tests.map((test) => test.file)).toEqual(['story:price--only']);

      // Both reads' lines belong to it: the fold unions crossings rather than
      // letting the later read stand in for the pair.
      expect(await selectTestFiles(coverageFile, diffAt('price.js', PREMIUM_LINE))).toEqual([
        'story:price--only',
      ]);
      expect(await selectTestFiles(coverageFile, diffAt('price.js', PLAIN_LINE))).toEqual([
        'story:price--only',
      ]);
    });
  });

  it('gives a module-scope edit every subject the page served', async () => {
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;

      // The module evaluates once, inside the first subject's window — which is
      // exactly the attribution that would be a lie if it were kept.
      const realm = evaluate(transformed.code);
      realm.price(20);
      const first = realm.collector.drain();
      realm.price(1);
      const second = realm.collector.drain();

      await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [
          { owner: 'story:price--premium', journal: first },
          { owner: 'story:price--plain', journal: second },
        ],
      });

      const coverage = await readTestCoverage(coverageFile);
      const root_ = coverage.modules[0]!.blocks.find((block) => block.kind === 'module')!;
      expect(root_.testFiles).toEqual(['story:price--plain', 'story:price--premium']);
    });
  });

  it('marks a module it cannot parse, so an edit to it selects every subject that loaded it', async () => {
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const broken = 'export const = ;\n';
      const module = resolve(root, 'broken.js');
      await writeFile(module, broken, 'utf8');

      const transformed = testSelectionProbes({ root }).transform.handler(broken, module);

      expect(transformed?.code.startsWith(broken)).toBe(true);
      expect(transformed?.code.endsWith(`\n;import "variance-authority:execution-collector";`)).toBe(true);
      // The module's own text throws wherever it runs; what follows it is the mark.
      const realm = evaluate(transformed!.code.replace(broken, ''));
      await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [{ owner: 'story:broken--loaded', journal: realm.collector.drain() }],
      });

      expect(await selectTestFiles(coverageFile, diffAt('broken.js', 1))).toEqual(['story:broken--loaded']);
    });
  });

  it('gives every region entered during module initialization every subject the page served', async () => {
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, INITIALIZING, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(INITIALIZING, module)!;

      // `label(1)` runs once, while the module evaluates, inside the first
      // subject's window. The second subject never calls it and depends on it.
      const realm = evaluate(transformed.code);
      realm.price(20);
      const first = realm.collector.drain();
      realm.price(1);
      const second = realm.collector.drain();

      await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [
          { owner: 'story:price--premium', journal: first },
          { owner: 'story:price--plain', journal: second },
        ],
      });

      expect(await selectTestFiles(coverageFile, diffAt('price.js', LABEL_PLAIN_LINE))).toEqual([
        'story:price--plain',
        'story:price--premium',
      ]);
      // The window closed with the last statement: what the second subject
      // did on its own is its own, and what nobody entered selects nobody.
      expect(await selectTestFiles(coverageFile, diffAt('price.js', LATER_PLAIN_LINE))).toEqual([
        'story:price--plain',
      ]);
      expect(await selectTestFiles(coverageFile, diffAt('price.js', LABEL_PREMIUM_LINE))).toEqual([]);
    });
  });

  it('marks the regions every subject was credited with as loaded rather than crossed', async () => {
    // The two lists a block carries answer two questions. `testFiles` is who
    // may not skip this line; `loadedBy` is who is on that list because the
    // module was evaluated rather than because they ran it. A reader that
    // cannot tell them apart reads the initialization of a hub module as
    // three hundred stories walking it.
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, INITIALIZING, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(INITIALIZING, module)!;

      const realm = evaluate(transformed.code);
      realm.price(20);
      const first = realm.collector.drain();
      realm.price(1);
      const second = realm.collector.drain();

      await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [
          { owner: 'story:price--premium', journal: first },
          { owner: 'story:price--plain', journal: second },
        ],
      });

      const coverage = await readTestCoverage(coverageFile);
      const blocks = coverage.modules[0]!.blocks;
      const holding = (line: number): (typeof blocks)[number] =>
        blocks
          .filter((block) => block.startLine <= line && line <= block.endLine)
          .sort((left, right) => left.startLine - right.startLine)
          .at(-1)!;

      // `label(1)` ran while the module evaluated, so both subjects hold it
      // and neither of them ran it.
      const initializing = holding(LABEL_PLAIN_LINE);
      expect(initializing.testFiles).toEqual(['story:price--plain', 'story:price--premium']);
      expect(initializing.loadedBy).toEqual(['story:price--plain', 'story:price--premium']);

      // What a subject walked in its own window is crossed and not loaded, so
      // the property is absent rather than empty.
      const walked = holding(LATER_PLAIN_LINE);
      expect(walked.testFiles).toEqual(['story:price--plain']);
      expect(walked).not.toHaveProperty('loadedBy');
    });
  });

  it('writes a declared precondition onto every subject, and leaves out one that is gone', async () => {
    // The seam's own configuration is what nothing enters: no module row
    // answers for a `preview` file or a `globalSetup`, so without this a
    // commit that edits one selects nothing at all.
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');
      await writeFile(resolve(root, 'preview.js'), 'export const decorators = [];\n', 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;
      const realm = evaluate(transformed.code);
      realm.price(20);
      const premium = realm.collector.drain();
      realm.price(1);
      const plain = realm.collector.drain();

      await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        preconditions: ['preview.js', 'gone.js'],
        subjects: [
          { owner: 'story:price--premium', journal: premium },
          { owner: 'story:price--plain', journal: plain },
        ],
      });

      const coverage = await readTestCoverage(coverageFile);
      for (const test of coverage.tests) {
        expect(test.preconditions.map((precondition) => precondition.name)).toEqual(['preview.js']);
      }
      // Editing it selects every story, which is what a precondition is for.
      expect(await selectTestFiles(coverageFile, diffAt('preview.js', 1))).toEqual([
        'story:price--plain',
        'story:price--premium',
      ]);
    });
  });

  it('stamps the commit the checkout was at, and nothing when there is none', async () => {
    // An index's whole position in time and space. A reader diffs from here to
    // the working tree to learn what has changed since; without it there is
    // nothing to diff against, which is the honest record of a recording made
    // outside a checkout and leaves a caller running everything.
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;
      const realm = evaluate(transformed.code);
      realm.price(20);
      const journal = realm.collector.drain();
      const subjects = [{ owner: 'story:price--premium', journal }];

      await recordExecution({ root, cacheRoot, coverageFile, subjects });
      expect(await readTestCoverage(coverageFile)).not.toHaveProperty('commit');

      const head = await checkout(root);
      await recordExecution({ root, cacheRoot, coverageFile, subjects });
      expect((await readTestCoverage(coverageFile)).commit).toBe(head);
    });
  });

  it('refuses an index it cannot read, naming it, rather than recording over it', async () => {
    // One build reads what it wrote, so an index it cannot read is another
    // build's: recording over it would drop that build's evidence unseen.
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;
      const realm = evaluate(transformed.code);
      realm.price(20);
      const journal = realm.collector.drain();
      await writeFile(coverageFile, 'half a copy of something else', 'utf8');

      const recording = recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [{ owner: 'story:price--premium', journal }],
      });

      await expect(recording).rejects.toThrow(new RegExp(`${coverageFile}.*It was written by another build, so it is left as it was and this run lays nothing over it; deleting it is the operator's\\.$`, 'su'));
      expect(await readFile(coverageFile, 'utf8')).toBe('half a copy of something else');
    });
  });

  it('keeps both contributions when two processes merge at once', async () => {
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;

      const realm = evaluate(transformed.code);
      realm.price(20);
      const premium = realm.collector.drain();
      realm.price(1);
      const plain = realm.collector.drain();

      // Two Playwright workers are two processes over one index. Unlocked, the
      // later rename would carry only what its own reader saw. Both start at
      // once and both find the index held; they are let in one at a time.
      const [first, second] = await inTurn(coverageFile, [
        () => recordExecution({
          root,
          cacheRoot,
          coverageFile,
          subjects: [{ owner: 'tests/premium.spec.ts', journal: premium }],
        }),
        () => recordExecution({
          root,
          cacheRoot,
          coverageFile,
          subjects: [{ owner: 'tests/plain.spec.ts', journal: plain }],
        }),
      ]);
      expect([first.recorded, second.recorded]).toEqual([true, true]);

      const coverage = await readTestCoverage(coverageFile);
      expect(coverage.tests.map((test) => test.file).sort()).toEqual([
        'tests/plain.spec.ts',
        'tests/premium.spec.ts',
      ]);
      expect(await selectTestFiles(coverageFile, diffAt('price.js', PREMIUM_LINE))).toEqual([
        'tests/premium.spec.ts',
      ]);
    });
  }, TURNS_TEST_TIMEOUT_MS);

  it('lets a story file select the story, through a precondition nothing enters', async () => {
    await inRoot(async (root) => {
      const cacheRoot = resolve(root, 'cache');
      const coverageFile = resolve(root, 'coverage.bin');
      const module = resolve(root, 'price.js');
      await writeFile(module, SOURCE, 'utf8');
      await writeFile(resolve(root, 'price.stories.js'), 'export default {};\n', 'utf8');

      const plugin = testSelectionProbes({ root });
      const transformed = plugin.transform.handler(SOURCE, module)!;
      const realm = evaluate(transformed.code);
      realm.price(20);

      const precondition = await preconditionOf(root, 'price.stories.js');
      expect(precondition?.name).toBe('price.stories.js');

      await recordExecution({
        root,
        cacheRoot,
        coverageFile,
        subjects: [
          {
            owner: 'story:price--premium',
            journal: realm.collector.drain(),
            preconditions: [precondition!],
          },
        ],
      });

      expect(await selectTestFiles(coverageFile, diffAt('price.stories.js', 1))).toEqual([
        'story:price--premium',
      ]);
    });
  });
});
