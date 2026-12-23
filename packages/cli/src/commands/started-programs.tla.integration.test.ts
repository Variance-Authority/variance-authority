/// <depends path="../../test/fixtures/recorded/vitest.config.mjs" />
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { readTestCoverage, writeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { distinct, replaysTogether } from '../../../../tools/tla-replay.js';
import { committedCheckout, repository } from './committed-checkout.fixture.js';
import { indexOutput } from './index-command.js';
import { selectOutput } from './select-command.js';
import cases from './__fixtures__/started-programs.cases.json' with { type: 'json' };

// Test plan: tools/tla-test-plans/started-programs.json

type Question = (typeof cases)[number]['question'];

const config = readFileSync(join(repository, 'packages/cli/test/fixtures/recorded/vitest.config.mjs'), 'utf8');

/** The module each program loads, the program nothing parses, and the module no program loads. */
const changed: Readonly<Record<string, string>> = {
  cli: 'src/cli-work.mjs',
  worker: 'src/worker-work.mjs',
  tool: 'bin/tool',
  elsewhere: 'src/elsewhere.mjs',
};
/** How a caller spells each program, and the file selection names for it. */
const started: Readonly<Record<string, { readonly args: string; readonly file: string | null }>> = {
  cli: { args: "[path('../src/cli.mjs')]", file: 'src/cli.mjs' },
  worker: { args: "[path('../src/worker.mjs')]", file: 'src/worker.mjs' },
  tool: { args: "[path('../bin/tool')]", file: 'bin/tool' },
  inline: { args: "['-e', '0']", file: null },
};

const testOf = (at: number): string => `test/scenario-${at}.test.js`;
const callerOf = (at: number): string => `test/scenario-${at}.caller.mjs`;

/** The helper that starts the programs, with a `/// <depends>` for each one declared. */
function caller(programs: readonly string[], declared: readonly string[]): string {
  return `${declared.map((name) => `/// <depends path="../src/${name}.mjs" />\n`).join('')}import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const path = (file) => fileURLToPath(new URL(file, import.meta.url));

export function statuses() {
  return [${programs.map((name) => `spawnSync(process.execPath, ${started[name]!.args}).status`).join(', ')}];
}
`;
}

function files(questions: readonly Question[]): Readonly<Record<string, string>> {
  const program = (name: string) => ({
    [`src/${name}.mjs`]: `import { work } from './${name}-work.mjs';\nprocess.exitCode = work();\n`,
    [`src/${name}-work.mjs`]: 'export function work() {\n  return 0;\n}\n',
  });
  const scenarios = questions.flatMap(({ history, then }, at) => [
    [callerOf(at), caller(history[0]!.started, then)],
    [testOf(at), `import { expect, test } from 'vitest';
import { statuses } from './scenario-${at}.caller.mjs';

test('starts its programs', () => expect(statuses().filter((status) => status !== 0)).toEqual([]));
test('starts nothing', () => expect(1).toBe(1));
`],
  ]);
  return {
    'package.json': '{"name":"started-programs","private":true,"type":"module"}\n',
    '.gitignore': 'node_modules\n.recording\n',
    'vitest.config.ts': config,
    ...program('cli'),
    ...program('worker'),
    'bin/tool': 'function status() {\n  return 0;\n}\nprocess.exitCode = status();\n',
    'src/elsewhere.mjs': 'export function elsewhere() {\n  return 0;\n}\n',
    'test/elsewhere.test.js': `import { expect, test } from 'vitest';
import { elsewhere } from '../src/elsewhere.mjs';
test('is elsewhere', () => expect(elsewhere()).toBe(0));
`,
    ...Object.fromEntries(scenarios),
  };
}

function run(root: string, args: readonly string[] = []) {
  const { VARIANCE_AUTHORITY_SINCE: _since, VARIANCE_AUTHORITY_LOCAL: _local, VARIANCE_AUTHORITY_BUDGET: _budget, ...env } = process.env;
  return promisify(execFile)(process.execPath, [join(repository, 'node_modules/vitest/vitest.mjs'), 'run', ...args], { cwd: root, env });
}

interface Kept<Started> {
  readonly test: string;
  readonly started: Started;
}

interface Reading {
  readonly skip: readonly string[];
  readonly selected?: readonly { readonly test: string }[];
  readonly unfollowed?: readonly Kept<'unwatched' | readonly { readonly program: string | null }[]>[];
  readonly vouched?: readonly Kept<readonly { readonly program: string | null }[]>[];
}

/** The programs of `starts`, by the names the cases give them. */
function namedIn(starts: 'unwatched' | readonly { readonly program: string | null }[] | undefined): readonly string[] {
  const programs = typeof starts === 'object' ? starts.map(({ program }) => program) : [];
  return Object.keys(started).filter((name) => programs.includes(started[name]!.file));
}

/** What the selection says of one test file, which programs it names for it, and which it takes a declaration's word for. */
function decided(reading: Reading, test: string) {
  const starts = reading.unfollowed?.find((entry) => entry.test === test)?.started;
  const named = namedIn(starts);
  const vouched = namedIn(reading.vouched?.find((entry) => entry.test === test)?.started);
  const decision = reading.skip.includes(test) ? 'not reached'
    : reading.selected?.some((entry) => entry.test === test) === true ? 'reached'
      : named.length > 0 ? 'unfollowed'
        : starts === 'unwatched' ? 'unwatched' : 'unfinished';
  return { admits: !reading.skip.includes(test), decision, named: distinct(named), vouched: distinct(vouched) };
}

replaysTogether('leaves a test out only where every Node program it started is read', cases, async (questions) => {
  const root = await committedCheckout('variance-started-programs-', files(questions));
  const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = join(root, '.recording');
  try {
    await indexOutput({ cwd: root });
    await run(root);
    for (const [at, { history }] of questions.entries()) {
      if (history.length > 1) await run(root, [testOf(at), '-t', 'starts nothing']);
    }
    // A recording from before anything watched holds the same rows without the starts.
    const unwatched = new Set(questions.flatMap(({ history }, at) => history.at(-1)!.watch === 'not watched' ? [testOf(at)] : []));
    const coverageFile = testCoverageFile(root);
    const held = await readTestCoverage(coverageFile);
    await writeTestCoverage(coverageFile, { ...held, tests: held.tests.map((test) => {
      const { startedPrograms: _starts, ...row } = test;
      return unwatched.has(test.file) ? row : test;
    }) });
    for (const [at, { history, now }] of questions.entries()) {
      await writeFile(join(root, callerOf(at)), caller(history[0]!.started, now));
    }
    const readings: Record<string, Reading> = {};
    for (const [change, file] of Object.entries(changed)) {
      const before = await readFile(join(root, file), 'utf8');
      await writeFile(join(root, file), before.replace('return 0;', 'return 1;'));
      readings[change] = JSON.parse((await selectOutput({ cwd: root, format: 'json' })).out) as Reading;
      await writeFile(join(root, file), before);
    }
    return questions.map(({ change }, at) => decided(readings[change]!, testOf(at)));
  } finally {
    if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
    else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
    await rm(root, { recursive: true, force: true });
  }
}, 120_000);
