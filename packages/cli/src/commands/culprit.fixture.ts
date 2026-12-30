// compass: variance-authority.reach
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { commitRunsFile } from '@variance-authority/sense/commit-runs';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { recordOfCases, withCaseSections } from '@variance-authority/sense/cases';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { afterEach } from 'vitest';
// Sense publishes the readers of these two and not their writers, which only a recording run calls.
import { attemptsSection } from '../../../sense/src/test-selection/__fixtures__/attempts.js';
import { commitRunsText } from '../../../sense/src/test-selection/commit-runs-text.js';
import type { ParsedCulprit } from '../culprit-args.js';
import { committedCheckout } from './committed-checkout.fixture.js';
import { runCulprit } from './culprit.js';
import { git } from './review-fixture.js';

/** A history whose runs `gh` would name, a red run's record, and a command that runs the test files it is given. */

/** Runs each named file in one process, in the order given, and logs the run: the stand-in for a runner without isolation. */
const RUNNER = `import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
const [log, ...files] = process.argv.slice(2);
appendFileSync(log, files.join(' ') + '\\n');
for (const file of files) await import(pathToFileURL(file).href);
`;

/** Declares one suite, whose record is `suites/unit/coverage.bin`. */
const UNIT = JSON.stringify({ suites: { unit: { kind: 'unit' } } });

/** A case of the red run: its file, its name, how it ended, and the source files it entered. */
export interface RanCase {
  readonly file: string;
  readonly name: string;
  readonly ended: string;
  readonly entered?: readonly string[];
}

export interface Asked {
  readonly code: number;
  readonly out: string;
  readonly err: string;
  /** What the command was given, one entry a run. */
  readonly ran: readonly string[];
  /** The `gh` calls made. */
  readonly calls: readonly (readonly string[])[];
}

/** What to ask of the run beside its command: the facts `gh` gives of it, the green runs it lists, and which records its artifacts hold. */
export interface Over extends Partial<ParsedCulprit> {
  readonly crashed?: readonly string[];
  readonly facts?: Readonly<Record<string, unknown>>;
  readonly greens?: readonly string[];
  /** The run's jobs, a hundred of them to a page. */
  readonly jobs?: readonly object[];
  readonly shard?: readonly RanCase[];
  /** The cases of records an earlier commit's runs left in a restored cache: a suite's, and the one of a project that declares none. */
  readonly leftover?: readonly RanCase[];
  /** Whether the restored cache also holds an earlier run's record of cases that instrumented no module. */
  readonly casesOnly?: boolean;
  /** Whether the jobs stopped before they wrote a record. */
  readonly unrecorded?: boolean;
  /** The run's tests ran where git gave no commit, such as a container without the checkout's `.git`. */
  readonly uncommitted?: boolean;
  /** What a restored cache holds where the red commit's config places no record, a retired suite's or the one from before suites: cases with no commit named, or files that cannot be read. */
  readonly undeclared?: readonly RanCase[] | 'unreadable';
  /** Whether a second shard's record was cut short. */
  readonly truncated?: boolean;
  /** The first word of the `gh` call that fails. */
  readonly down?: string;
}

export function culpritFixture() {
  const made: string[] = [];
  afterEach(async () => {
    await Promise.all(made.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });
  const temporary = async (): Promise<string> => {
    const dir = await mkdtemp(join(tmpdir(), 'va-culprit-test-'));
    made.push(dir);
    return dir;
  };

  /** A checkout that declares the suite `unit` unless `files` holds another config, whose first commit holds `files`, and one commit after it for each of `merges`, a file given `null` removed. */
  const history = async (files: Readonly<Record<string, string>>, merges: readonly Readonly<Record<string, string | null>>[]): Promise<{ root: string; commits: string[] }> => {
    const root = await committedCheckout('va-culprit-', { 'run.mjs': RUNNER, 'variance.config.json': UNIT, ...files });
    made.push(root);
    const commits = [git(root, ['rev-parse', 'HEAD']).trim()];
    for (const [at, merge] of merges.entries()) {
      for (const [path, text] of Object.entries(merge)) {
        await mkdir(dirname(join(root, path)), { recursive: true });
        await (text === null ? rm(join(root, path)) : writeFile(join(root, path), text));
      }
      git(root, ['add', '-A']);
      git(root, ['commit', '--quiet', '-m', `change ${at + 1}`]);
      commits.push(git(root, ['rev-parse', 'HEAD']).trim());
    }
    return { root, commits };
  };

  /** Writes the record a red shard uploads under `dir`; a file of `crashed` ran and reported no case. */
  const recorded = async (dir: string, commit: string | undefined, cases: readonly RanCase[], { crashed = [], shard = 0, layout = 'suites/unit' }: { crashed?: readonly string[] | undefined; shard?: number; layout?: string } = {}): Promise<void> => {
    const at = join(dir, `variance-shard-unit-${shard}`, 'key', layout, 'coverage.bin');
    await mkdir(dirname(at), { recursive: true });
    const files = [...new Set([...cases.map(({ file }) => file), ...crashed])];
    const passed = (file: string) => !crashed.includes(file) && cases.every((one) => one.file !== file || one.ended === 'passed');
    const sources = [...new Set(cases.flatMap(({ entered = [] }) => entered))].sort();
    await writeTestCoverage(at, {
      version: 3, instrumentation: 'fixture-instrumentation', ...(commit === undefined ? {} : { commit }),
      modules: sources.map((file) => ({
        file, sourceDigest: 'v1:0', instrumented: true,
        blocks: [{ ordinal: 0, kind: 'module', name: '<module>', path: '', owner: undefined, digest: 'v1:0', startLine: 1, endLine: 1, source: true, testFiles: [...new Set(cases.filter(({ entered = [] }) => entered.includes(file)).map((one) => one.file))] }],
      })),
      tests: files.map((file) => ({ file, complete: passed(file), preconditions: [{ name: 'package.json', digest: 'v1:0' }] })),
    });
    const ids = cases.map((_, at) => `c${at}`);
    await writeFile(at, withCaseSections(await readFile(at), {
      index: encodeAsSetExecutionIndex({
        tests: cases.map(({ file, name }, at) => ({ id: ids[at]!, file, name, stopped: false })),
        modules: sources.map((file) => ({
          file,
          blocks: [{ kind: 'function', name: 'f', path: 'f', startLine: 1, endLine: 1, source: true, crossings: cases.flatMap(({ entered = [] }, test) => (entered.includes(file) ? [{ test, distance: 0 }] : [])) }],
        })),
      }),
      attempts: attemptsSection(cases.map(({ ended }, at) => ({ case: ids[at]!, attempt: 1, ended })), ids),
    }));
    const latest = new Date(0).toISOString();
    await writeFile(commitRunsFile(at), commitRunsText({ ...(commit === undefined ? {} : { commit }), latest, runs: 1, landings: [{ files, first: latest, latest, runs: 1 }] }));
  };

  /** Asks culprit of the red run 9 at the last of `commits`, the green run before it at the first. */
  const ask = async (
    { root, commits }: { root: string; commits: readonly string[] },
    cases: readonly RanCase[],
    { crashed, run, facts, greens = [commits[0]!], jobs = [], shard, leftover, casesOnly, unrecorded, uncommitted, undeclared, truncated, down, ...over }: Over = {},
  ): Promise<Asked> => {
    const log = join(await temporary(), 'runs');
    await writeFile(log, '');
    const calls: (readonly string[])[] = [];
    const gh = async (args: readonly string[]) => {
      calls.push(args);
      if (args[0] === down) throw Object.assign(new Error('gh failed'), { stderr: 'HTTP 502' });
      if (args[0] === 'run') {
        const dir = args[args.indexOf('--dir') + 1]!;
        const layout = git(root, ['show', `${commits.at(-1)}:variance.config.json`]) === UNIT ? 'suites/unit' : '';
        await writeFile(join(dir, 'notes.txt'), '');
        if (unrecorded !== true) await recorded(dir, uncommitted === true ? undefined : commits.at(-1)!, cases, { crashed, layout });
        if (shard !== undefined) await recorded(dir, commits.at(-1)!, shard, { shard: 1, layout });
        const unreadable = async (...at: readonly string[]) => {
          await mkdir(join(dir, ...at), { recursive: true });
          await writeFile(join(dir, ...at, 'coverage.bin'), 'unreadable');
        };
        if (truncated === true) await unreadable('variance-shard-unit-1', 'key', layout);
        for (const old of undeclared === undefined ? [] : ['', 'suites/retired'].filter((one) => one !== layout)) {
          if (undeclared === 'unreadable') await unreadable('variance-shard-unit-0', 'key', old);
          else await recorded(dir, undefined, undeclared!, { layout: old });
        }
        for (const old of leftover === undefined ? [] : ['', 'suites/unit']) await recorded(dir, commits[0]!, leftover!, { shard: 2, layout: old });
        if (casesOnly === true) {
          const at = join(dir, 'variance-shard-unit-3', 'key', layout, 'coverage.bin');
          await mkdir(dirname(at), { recursive: true });
          await writeFile(at, recordOfCases({ last: Buffer.from(JSON.stringify({ commit: commits[0]!, at: new Date(0).toISOString(), files: [], cases: [] })) }));
        }
        // A record of main another version of the CLI fetched into the same cache.
        if (leftover !== undefined) await unreadable('variance-shard-unit-2', 'key', 'share', 'read', 'unit', commits[0]!);
        return { stdout: '' };
      }
      const red = { id: 9, head_sha: commits.at(-1), head_branch: 'main', event: 'push', workflow_id: 5, conclusion: 'failure', ...facts };
      const page = /\/runs\/9\/jobs\?.*\bpage=(\d+)/.exec(args[1]!)?.[1];
      if (page !== undefined) return { stdout: JSON.stringify({ jobs: jobs.slice((Number(page) - 1) * 100, Number(page) * 100) }) };
      return { stdout: JSON.stringify(args[1]!.includes('/workflows/') ? { workflow_runs: greens.map((head_sha, at) => ({ id: 3 + at, head_sha })) } : red) };
    };
    let out = '';
    let err = '';
    const parsed: ParsedCulprit = { command: 'culprit', id: '9', records: 'variance-shard-*', format: 'text', run: run ?? [process.execPath, 'run.mjs', log, '{files}'], ...over };
    const code = await runCulprit(parsed, { out: (text) => { out += text; }, err: (text) => { err += text; } }, { cwd: root, exec: gh });
    return { code, out, err, calls, ran: (await readFile(log, 'utf8')).split('\n').filter((line) => line !== '') };
  };

  return { history, ask, temporary };
}
