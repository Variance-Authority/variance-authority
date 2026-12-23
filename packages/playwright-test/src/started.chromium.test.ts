import { readTestCoverage } from '@variance-authority/sense/coverage';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BROWSER_AVAILABLE, removeRuns } from './runs.fixture.js';
import { passing } from './sharded-files.fixture.js';

// The Node programs each spec started, over real Playwright: one worker runs
// every spec, so nothing but the running test says whose a start is.

if (!BROWSER_AVAILABLE) console.warn('\npackages/playwright-test started programs: skipped.\n  no browser — npx playwright install chromium\n');

const at = (file: string) => `packages/playwright-test/test/fixtures/started/${file}`;

describe.runIf(BROWSER_AVAILABLE)('the Node programs a Playwright spec started, in the record', () => {
  let started: Record<string, readonly (string | null)[] | string | undefined>;
  let callers: readonly string[];

  beforeAll(async () => {
    const { coverageFile } = await passing([], undefined, 'started');
    const { tests } = await readTestCoverage(coverageFile);
    const all = tests.flatMap(({ startedPrograms }) => (Array.isArray(startedPrograms) ? startedPrograms : []));
    callers = [...new Set(all.map(({ caller }) => caller))];
    started = Object.fromEntries(tests.map(({ file, startedPrograms: held }) =>
      [file, Array.isArray(held) ? held.map(({ program }) => program).sort() : held]));
  }, 180_000);
  afterAll(removeRuns);

  it('holds what its top level, its hooks and its tests started, each once', () => {
    expect(started[at('tests/b-starts.spec.ts')]).toEqual(['after', 'before', 'during', 'loaded'].map((name) => at(`programs/${name}.mjs`)));
    expect(callers).toEqual([at('src/start.ts')]);
  });

  it('gives a start between two specs to both, since either may have made it', () => {
    expect(started[at('tests/a-none.spec.ts')]).toEqual([at('programs/before.mjs'), at('programs/loaded.mjs')]);
    expect(started[at('tests/c-last.spec.ts')]).toEqual([at('programs/after.mjs')]);
  });

  it('holds what a test started while a session of the additive helper was open', () => {
    expect(started[at('tests/d-helper.spec.ts')]).toContain(at('programs/helper.mjs'));
  });

  it('says nobody watched a spec only the additive helper records, as its session ends before the hooks do', () => {
    expect(started).toHaveProperty([at('tests/f-late.spec.ts')], undefined);
  });

  it('says nobody watched a spec that a second project ran unwatched, whatever the first one saw', () => {
    expect(started).toHaveProperty([at('tests/g-both.spec.ts')], undefined);
  });

  it('says nobody watched a spec whose tests ran in two workers, only one of them with the fixture', () => {
    expect(started).toHaveProperty([at('tests/h-mixed.spec.ts')], undefined);
  });

  it('says nobody watched a spec whose project records nothing, and not that it started none', () => {
    expect(started).toHaveProperty([at('tests/e-off.spec.ts')], undefined);
  });
});
