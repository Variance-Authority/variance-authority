/**
 * The process that folds what the workers recorded.
 *
 * Playwright runs specs in worker processes, and the execution index is one
 * file that is merged rather than appended to. The merge retires the previous
 * crossings of every file whose incoming row says it finished, which is right
 * for one process that recorded a file whole and wrong for two that each
 * recorded part of one: the later row wins and the earlier worker's regions
 * leave the index. The spec is then recorded as fully observed with half of
 * what it walked, and the next `--since` skips it over a line that ran. Nothing
 * fails; the run is green and the index quietly wrong, which is the one
 * direction selection may not go.
 *
 * So the workers stage and this folds. Install it beside the recording
 * fixtures, in the same configuration:
 *
 * ```ts
 * export default defineConfig({
 *   reporter: [['list'], ['@variance-authority/playwright-test/reporter']],
 * });
 * ```
 *
 * It is worth installing for a single-worker run too: a worker that finds no
 * staging directory merges for itself and says so, and one that does contribute
 * costs a file write it would have spent on the merge anyway.
 *
 * Under `--shard k/n` it also places the shard, by whole files
 * (`whole-file-shard.ts`), and turns Playwright's own split off. Below
 * Playwright 1.62 nothing calls `preprocess`, so Playwright's split runs:
 * `withTestSelection` refuses such a run when the configuration is evaluated,
 * and a configuration that names this reporter without it is not refused.
 */

import type { FullConfig, FullResult, Reporter, Suite, TestError } from '@playwright/test/reporter';
import {
  closeStage,
  foldStage,
  openStage,
  recordExecution,
  stagingDirectory,
  type InstrumentMode,
} from '@variance-authority/sense/journal';
import {
  landingTimes,
  recordFileFor,
  repositoryRoot,
  selectedLines,
} from '@variance-authority/sense/test-selection';
import { fileSelection, keptFiles } from './file-selection.js';
import { fileOwner } from './test-coordinate.js';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { placeWholeFiles, type Preprocess } from './whole-file-shard.js';

/**
 * Where the folded record goes. The same values the fixtures were given.
 *
 * They have to match: the workers stage crossings recorded against one root and
 * one build's records, and this resolves them against whatever it is told. A
 * mismatch is not an error anybody sees — it is a record written under paths no
 * later run will ask about.
 */
export interface ExecutionReporterOptions {
  /**
   * A directory inside the repository; defaults to the cwd. Recorded paths are
   * relative to the checkout it sits in, never to it.
   */
  readonly root?: string;
  /** Where the coverage layers live. Defaults to the repository's cache. */
  readonly cacheRoot?: string;
  /** The coverage index. Defaults to the repository's cache. */
  readonly coverageFile?: string;
  /** The suite this run is, as the root `variance.config.json` declares it under `suites`. */
  readonly suite?: string;
  /**
   * The probe recipe the build placed, matching `testSelectionProbes()`'s
   * `mode`. `presence` when absent, as it is there.
   *
   * It has to be the same answer on both sides: a snapshot names the recipe
   * its ordinals were cut by, and a fold that claims another one refuses every
   * journal the run collected.
   */
  readonly mode?: InstrumentMode;
  /**
   * Files whose contents are preconditions of every spec this run recorded.
   *
   * A `globalSetup`, a fixture module the specs share, a seeded database
   * dump — nothing *enters* them, so no module row answers for them, and
   * without this a commit that edits one selects nothing at all.
   */
  readonly preconditions?: readonly string[];
}

/**
 * Fold every worker's contribution into one record, once, at the end of the run.
 *
 * Unnamed because a Playwright reporter is loaded by path and read off the
 * default export, so the name would be for nobody: the configuration names the
 * entrypoint, never the class.
 */
export default class implements Reporter {
  readonly #options: ExecutionReporterOptions;
  readonly #root: string;
  // Against `root`, as every other seam resolves them and as the fixture does:
  // the workers stage beside this snapshot, so the fold has to write the same one.
  readonly #coverageFile: string | undefined;
  readonly #snapshot: string;
  readonly #start: string;
  #directory: string | undefined;
  /** What the run failed on outside a test. */
  readonly #errors: TestError[] = [];
  /** The run's configuration, from `onBegin`, which Playwright calls before `onEnd` even when it found nothing. */
  #config: FullConfig | undefined;

  constructor(options: ExecutionReporterOptions = {}) {
    this.#options = options;
    const start = resolve(options.root ?? process.cwd());
    this.#start = start;
    this.#root = repositoryRoot(start);
    this.#coverageFile =
      options.coverageFile === undefined ? undefined : resolve(start, options.coverageFile);
    // Before any worker starts, so a suite the configuration does not declare
    // fails the run rather than the fold at its end.
    this.#snapshot = recordFileFor(this.#root, start, options);
  }

  /** Reporters print nothing here; the only lines are refusals, and those go to stderr. */
  printsToStdio(): boolean {
    return false;
  }

  /** Playwright 1.62 and newer: place a `--shard` by whole files, before Playwright would split it. */
  async preprocess(params: Preprocess): Promise<void> {
    this.#tellSelected(params.suite);
    const times = landingTimes(this.#snapshot, {
      root: this.#root,
      from: this.#start,
      ...(this.#options.suite === undefined ? {} : { suite: this.#options.suite }),
      byFile: this.#coverageFile !== undefined,
    });
    await placeWholeFiles(params, this.#root, times, (line) => process.stderr.write(`${line}\n`));
  }

  onBegin(config: FullConfig, suite: Suite): void {
    this.#config = config;
    this.#tellSelected(suite);
    // Before the first worker is forked, because a worker inherits the
    // environment as it stood when it started and has no other way to be told.
    // Beside the snapshot, so a suite that redirected its index redirects this
    // too and two projects sharing a checkout do not share a directory.
    this.#directory = resolve(dirname(this.#snapshot), `.run-${process.pid}-${randomUUID()}`);
    openStage(this.#directory);
  }

  onError(error: TestError): void {
    this.#errors.push(error);
  }

  async onEnd(result?: FullResult): Promise<{ status?: FullResult['status'] } | undefined> {
    await this.#fold();
    // A selection that skips every spec file is an answer, the change reached
    // no test the record holds, and the run passes; Playwright has no setting
    // that passes "No tests found" for a configuration to set. Only then: the
    // same error after a `--grep` or an empty `testDir` is the run's own.
    // Playwright serializes the error it throws, so its message keeps the name.
    const noTests =
      result?.status === 'failed' &&
      this.#errors.length === 1 &&
      this.#errors[0]!.message?.startsWith('Error: No tests found') === true;
    if (!noTests || !this.#emptied()) return undefined;
    this.#tellSelected(undefined);
    return { status: 'passed' };
  }

  /** Whether the selection dropped a spec file and kept none. */
  #emptied(): boolean {
    const asked = fileSelection();
    if (asked?.selection === undefined || asked.dropped.size === 0 || this.#config === undefined) return false;
    return keptFiles(asked, this.#config.projects.map((project) => project.testMatch)).length === 0;
  }

  /**
   * Say what the selection kept of the files Playwright found, once, from the
   * first place that has them: `preprocess` sees every file before a shard is
   * placed, `onBegin` is where a Playwright older than 1.62 first does, and a
   * run the selection emptied reaches neither with a test, so `onEnd` says it.
   */
  #tellSelected(suite: Suite | undefined): void {
    const asked = fileSelection();
    if (asked?.selection === undefined || asked.told) return;
    const found = new Set((suite?.allTests() ?? []).map((test) => fileOwner(asked.root, test.location.file)));
    if (found.size === 0 && suite !== undefined) return;
    for (const line of selectedLines(asked.selection, [...found, ...asked.dropped])) process.stderr.write(`${line}\n`);
    asked.told = true;
  }

  async #fold(): Promise<void> {
    const directory = this.#directory ?? stagingDirectory();
    if (directory === undefined) return;
    try {
      // A run that staged nothing — a grep or a selection that left no case —
      // still lands, with no checks, so the record keeps none and the run
      // before it never answers for it.
      const staged = await foldStage(directory);
      const record = await recordExecution({
        root: this.#root,
        subjects: staged.subjects,
        ...(this.#options.cacheRoot === undefined ? {} : { cacheRoot: this.#options.cacheRoot }),
        ...(this.#coverageFile === undefined ? {} : { coverageFile: this.#coverageFile }),
        ...(this.#options.suite === undefined ? {} : { suite: this.#options.suite }),
        ...(this.#options.mode === undefined ? {} : { mode: this.#options.mode }),
        ...(this.#options.preconditions === undefined
          ? {}
          : { preconditions: this.#options.preconditions }),
        ...(staged.cases !== undefined && staged.cases.length > 0
          ? { cases: staged.cases }
          : {}),
        ...(this.#config === undefined ? {} : { workers: this.#config.workers }),
      });
      if (!record.recorded) {
        process.stderr.write(
          `variance-authority: recorded no test execution — ${record.because}\n`,
        );
      }
    } catch (error) {
      // The run is over and every verdict is already decided, so the expensive
      // thing has been bought. Losing the record costs the *next* selection its
      // narrowing, which is a full suite — the safe direction — while throwing
      // here would fail a run that passed.
      process.stderr.write(
        'variance-authority: recorded no test execution — the fold failed with ' +
          `${error instanceof Error ? error.message : String(error)}; this run is ` +
          'unaffected and the next `--since` will run every spec\n',
      );
    } finally {
      await closeStage(directory);
    }
  }
}
