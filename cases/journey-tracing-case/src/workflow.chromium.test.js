// The claim under test is that one execution of one spec, driven through a
// browser into a service the driver cannot see inside, comes back as two
// different kinds of evidence under one id: an announcement the spec waits on,
// and a record of which regions of that service's source it entered — enough
// for the next run to skip the spec that never went there.
//
// Nothing in this case writes a report. The service is handed a `Cookie` header
// and nothing else; the only artifact is the coverage index the driver merges
// into at teardown, and it is written to a directory this file made.

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { coveringTests, decodeExecutionIndex } from '@variance-authority/sense/execution';
import { narrowByExecution, selectTestFiles } from '@variance-authority/sense/selection';
import { describe, expect, it } from 'vitest';
import { unbuilt } from '../../unbuilt.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));

/** The one line a first run says: it has no times to order its files by. */
const UNTIMED = expect.stringContaining("files start in the runner's own order; no times at");

// Recorded names are relative to the checkout, and this case sits inside it.
const at = (path) => `${relative(dirname(dirname(root)), root)}/${path}`;
const cli = fileURLToPath(new URL('../../../node_modules/@playwright/test/cli.js', import.meta.url));

const BROWSER_AVAILABLE = (() => {
  try {
    return existsSync(chromium.executablePath());
  } catch {
    return false;
  }
})();

const live = BROWSER_AVAILABLE ? describe : describe.skip;

if (!BROWSER_AVAILABLE) {
  unbuilt(
    '\ncases/journey-tracing-case: skipped.' +
      '\n  no browser — npx playwright install chromium\n',
  );
}

// A port per invocation, because two of these runs may be in flight at once.
let next = 4519;

function playwright(work, env = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, 'test', '--config=src/playwright.config.mjs'], {
      cwd: root,
      env: {
        ...process.env,
        VA_PORT: String((next += 1)),
        VA_RESULTS: join(work, 'playwright-results'),
        VA_COVERAGE: join(work, 'coverage.bin'),
        VA_STATE: join(work, 'state.json'),
        // The inventory the service's build writes and the driver reads back.
        // Keyed by repository in the cache (docs/cache.md), and this repository
        // names no `cacheRoot`, so pointing both at one directory is the whole
        // of what keeps this run out of a developer's own cache.
        VARIANCE_AUTHORITY_CACHE: join(work, 'cache'),
        ...env,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let output = '';
    child.stdout.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.stderr.on('data', (chunk) => {
      output += chunk.toString();
    });
    child.on('error', reject);
    child.on('exit', (code) => resolve({ code, output }));
  });
}

async function inFreshWork(body) {
  const work = await mkdtemp(join(tmpdir(), 'variance-journey-'));
  try {
    return await body(work);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
}

/** One line of one file changed, in the only part of a diff the selector reads. */
function diffAt(file, line) {
  return `--- a/${file}\n+++ b/${file}\n@@ -${line},1 +${line},1 @@\n`;
}

/** The line a branch returns on, read from the source rather than counted here. */
async function lineOf(text) {
  const source = await readFile(join(root, 'src/pricing.mjs'), 'utf8');
  const found = source.split('\n').findIndex((line) => line.includes(text));
  expect(found, `${text} is in src/pricing.mjs`).toBeGreaterThan(-1);
  return found + 1;
}

live('a journey that crosses into a service', () => {
  it('is announced and recorded under one id, and narrows the next run', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work);
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('2 passed');
      // The half that is easy to pass by accident: a run whose heads went
      // missing says so here and records every spec as incomplete.
      expect(run.output.match(/variance-authority:.*/g)).toEqual([UNTIMED]);

      const coverage = join(work, 'coverage.bin');
      const euros = await lineOf("'1200 EUR'");
      const dollars = await lineOf("'1200 USD'");

      // Neither spec mentions the other's branch, and neither one ran a line of
      // this file: it executed in the service, and this is the driver reading
      // back what the service reported about it.
      expect(await selectTestFiles(coverage, diffAt(at('src/pricing.mjs'), euros))).toEqual([
        at('src/spec/euros.spec.mjs'),
      ]);
      expect(await selectTestFiles(coverage, diffAt(at('src/pricing.mjs'), dollars))).toEqual([
        at('src/spec/dollars.spec.mjs'),
      ]);
    });
  }, 120_000);

  it('keeps an account that lands after the worker ran its last spec', async () => {
    // One worker, so the second spec is the last thing it runs, and a handler
    // whose scope settles after its response: the spec is over before the
    // service has said what it entered.
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_WORKERS: '1', VA_TAIL_MS: '300' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output.match(/variance-authority:.*/g)).toEqual([UNTIMED]);

      const coverage = join(work, 'coverage.bin');
      expect(await selectTestFiles(coverage, diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'")))).toEqual([
        at('src/spec/euros.spec.mjs'),
      ]);
      expect(await selectTestFiles(coverage, diffAt(at('src/pricing.mjs'), await lineOf("'1200 USD'")))).toEqual([
        at('src/spec/dollars.spec.mjs'),
      ]);
    });
  }, 120_000);

  it('names the test inside the spec, when the run records cases', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output.match(/variance-authority:.*/g)).toEqual([UNTIMED]);

      const index = decodeExecutionIndex(await readFile(join(work, 'coverage.bin')));
      const named = async (text) =>
        coveringTests(index, { file: at('src/pricing.mjs'), line: await lineOf(text) }).map((test) => test.name);
      expect(await named("'1200 EUR'")).toEqual(['the euro branch is covered by this spec and no other']);
      expect(await named("'1200 USD'")).toEqual(['the dollar branch is covered by this spec and no other']);
    });
  }, 120_000);

  it('selects a spec that names no fixture of ours by the service lines it ran', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_SPECS: '{spec,page-only}/*.spec.mjs' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('4 passed');

      const coverage = join(work, 'coverage.bin');
      const dollars = await lineOf("'1200 USD'");
      expect(await selectTestFiles(coverage, diffAt(at('src/pricing.mjs'), dollars))).toEqual([
        at('src/page-only/page-only.spec.mjs'),
        at('src/spec/dollars.spec.mjs'),
      ]);

      const index = decodeExecutionIndex(await readFile(coverage));
      const named = async (text) =>
        coveringTests(index, { file: at('src/pricing.mjs'), line: await lineOf(text) }).map((test) => test.name);
      expect({ dollars: await named("'1200 USD'"), euros: await named("'1200 EUR'") }).toEqual({
        dollars: ['asks for the page alone', 'the dollar branch is covered by this spec and no other'],
        euros: ['opens its own context', 'the euro branch is covered by this spec and no other'],
      });
    });
  }, 120_000);

  it('keeps every spec for what a page the worker shares asked for, whichever test ran', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_WORKERS: '1', VA_SPECS: 'shared-page/*.spec.mjs' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('2 passed');

      expect(await selectTestFiles(join(work, 'coverage.bin'), diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'")))).toEqual([
        at('src/shared-page/first.spec.mjs'),
        at('src/shared-page/second.spec.mjs'),
      ]);
    });
  }, 120_000);

  it('keeps what a fixture of one test asks for from every other spec of the worker', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_WORKERS: '1', VA_SPECS: 'own-fixture/*.spec.mjs' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('3 passed');

      const euros = diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'"));
      const { entered, incomplete } = await narrowByExecution(join(work, 'coverage.bin'), euros);
      expect({ entered, incomplete }).toEqual({
        entered: [at('src/own-fixture/guest.spec.mjs')],
        incomplete: [at('src/own-fixture/signed-in.spec.mjs')],
      });
    });
  }, 120_000);

  it('keeps a spec whose test or hook runs while a page another spec opened is still open', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_WORKERS: '1', VA_SPECS: 'left-open/*.spec.mjs' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('3 passed');

      const euros = diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'"));
      const { entered, incomplete } = await narrowByExecution(join(work, 'coverage.bin'), euros);
      const kept = ['second', 'third'].filter((spec) => incomplete.includes(at(`src/left-open/${spec}.spec.mjs`)));
      expect({ entered, kept }).toEqual({ entered: [at('src/left-open/first.spec.mjs')], kept: ['second', 'third'] });
    });
  }, 120_000);

  it('keeps every spec for what a worker fixture asked for while the first test to need it ran', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_WORKERS: '1', VA_SPECS: 'shared-setup/*.spec.mjs' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('2 passed');

      const coverage = join(work, 'coverage.bin');
      const index = decodeExecutionIndex(await readFile(coverage));
      const dollars = coveringTests(index, { file: at('src/pricing.mjs'), line: await lineOf("'1200 USD'") });
      const euros = await selectTestFiles(coverage, diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'")));
      expect({ dollars: dollars.map((test) => test.name), euros }).toEqual({
        dollars: ['is the first to read the rate', 'is the second to read the rate'],
        euros: [at('src/shared-setup/first.spec.mjs'), at('src/shared-setup/second.spec.mjs')],
      });
    });
  }, 120_000);

  it('keeps a spec for what its `afterAll` asked for, when no test runs after it', async () => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_WORKERS: '1', VA_SPECS: 'after-last/*.spec.mjs' });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('1 passed');
      expect(run.output).not.toContain('variance-authority:');

      const { cookies } = JSON.parse(await readFile(join(work, 'state.json'), 'utf8'));
      const euros = diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'"));
      expect({ saved: cookies, euros: await selectTestFiles(join(work, 'coverage.bin'), euros) }).toEqual({
        saved: [],
        euros: [at('src/after-last/only.spec.mjs')],
      });
    });
  }, 120_000);

  // In `last-ask`, no test follows to bring the lines home. In `off-the-jar`,
  // the browser holds the journey, or a part of it, back from the service.
  it.each([
    ['a page its `afterAll` opened', 'last-ask/after-all', 'entered'],
    ['a worker page being torn down', 'last-ask/teardown', 'entered'],
    ['`request`, which carries no journey', 'last-ask/request', 'incomplete'],
    ['work the service did after it answered `request`', 'last-ask/late', 'incomplete'],
    ['work the service did after it answered a page, which the worker waits for last', 'last-ask/awaited', 'entered'],
    ['a page a worker fixture opened before ours', 'set-up-first/page', 'incomplete'],
    ['a `request` a worker fixture made before ours', 'set-up-first/request', 'incomplete'],
    ['a page whose service answers outside the path the origin names', 'off-the-jar/path', 'entered'],
    ['a page that logged out by dropping every cookie', 'off-the-jar/logout', 'incomplete'],
    ['a hook\'s page that logged out and closed with its browser', 'off-the-jar/hook-logout', 'incomplete'],
  ])('never skips a spec over the lines asked for by %s', async (_, spec, held) => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_WORKERS: '1', VA_SPECS: `${spec}.spec.mjs` });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('1 passed');

      const euros = diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'"));
      const { entered, incomplete } = await narrowByExecution(join(work, 'coverage.bin'), euros);
      expect({ entered, incomplete }).toEqual({ entered: [], incomplete: [], [held]: [at(`src/${spec}.spec.mjs`)] });
    });
  }, 120_000);

  // The other spec reaches the service with its journey, so the service is heard
  // from. It runs first: what the service ran for no journey goes out with its
  // next request that carries one, and here no such request follows.
  it.each([
    ['runs a spec whose request left with no cookies', 'omit', true],
    ['runs a spec whose page and service answer on different ports', 'cross-port', true],
    ['runs a spec whose request reached a second process of the service', 'replica', true],
    ['runs a spec whose API call set its own cookies', 'own-cookies', true],
    ['skips a spec that asked another host for something', 'elsewhere', false],
    ['skips a spec whose request the test answered itself', 'mocked', false],
    ['skips a spec whose request the browser answered from its cache', 'cached', false],
  ])('%s, where the service names another for the line', async (_, spec, runs) => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_WORKERS: '1', VA_SPECS: `{spec/euros,without-cookies/${spec}}.spec.mjs` });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('2 passed');
      expect(run.output.includes(`${spec}.spec.mjs is recorded as incomplete and runs next time: `), run.output).toBe(runs);

      const euros = diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'"));
      const { entered, incomplete, unfollowed } = await narrowByExecution(join(work, 'coverage.bin'), euros);
      const other = at(`src/without-cookies/${spec}.spec.mjs`);
      // One worker ran both specs, so both answer for the process `replica` starts. Its own row is
      // incomplete without that, and `unfollowed` names only the spec whose row is whole.
      const shared = spec === 'replica' ? [at('src/spec/euros.spec.mjs')] : [];
      expect({ entered, incomplete, unfollowed }).toEqual({
        entered: [at('src/spec/euros.spec.mjs')],
        incomplete: runs ? [...shared, other] : [],
        unfollowed: spec === 'replica'
          ? shared.map((test) => ({ test, started: [{ caller: other, program: at('src/server.mjs'), why: 'unread' }] }))
          : undefined,
      });
    });
  }, 120_000);

  // Each project is a worker of its own, and the first one's record is whole.
  // One at a time: a first project still asking takes home what the service ran
  // for the second, which had no journey, and is charged the line too.
  it.each([
    ['had no `baseURL`', 'address'],
    ['asked a service that reports nothing', 'silent'],
  ])('runs a spec whose second project %s, for the line only that project ran', async (_, second) => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_WORKERS: '1', VA_SECOND: second });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('2 passed');

      const euros = diffAt(at('src/pricing.mjs'), await lineOf("'1200 EUR'"));
      const { entered, incomplete } = await narrowByExecution(join(work, 'coverage.bin'), euros);
      expect({ entered, incomplete }).toEqual({ entered: [], incomplete: [at('src/two-projects/quote.spec.mjs')] });
    });
  }, 120_000);

  // One worker runs both files; a setup project is always another worker.
  it.each([
    ['the same worker', { VA_SPECS: 'saved-state/*.spec.mjs' }],
    ['a setup project', { VA_SETUP: '1' }],
  ])('leaves a saved state as the suite made it, and charges its reuse to no test that saved it: %s', async (_, env) => {
    await inFreshWork(async (work) => {
      const run = await playwright(work, { VA_CASES: '1', VA_WORKERS: '1', ...env });
      expect(run, run.output).toMatchObject({ code: 0 });
      expect(run.output).toContain('2 passed');

      const coverage = join(work, 'coverage.bin');
      const selected = async (text) => selectTestFiles(coverage, diffAt(at('src/pricing.mjs'), await lineOf(text)));
      const { cookies } = JSON.parse(await readFile(join(work, 'state.json'), 'utf8'));
      const index = decodeExecutionIndex(await readFile(coverage));
      const charged = coveringTests(index, { file: at('src/pricing.mjs'), line: await lineOf("'1200 EUR'") });
      expect({ saved: cookies.map(({ name }) => name), charged, euros: await selected("'1200 EUR'"), dollars: await selected("'1200 USD'") }).toEqual({
        saved: ['session'],
        // The `request` fixture carries no journey, so either file could own the line.
        charged: [],
        euros: [at('src/saved-state/first.spec.mjs'), at('src/saved-state/second.spec.mjs')],
        dollars: [at('src/saved-state/first.spec.mjs'), at('src/saved-state/second.spec.mjs')],
      });
    });
  }, 120_000);
});
