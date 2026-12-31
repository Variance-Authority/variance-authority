/**
 * The commands that answer before `variance.config.json` is read.
 *
 * `loadConfig` refuses when the file is not there, and it is right to: a run
 * that guessed its subjects would be observing something nobody chose. These
 * are the exceptions, and each is an exception for its own reason rather than
 * as a convenience, so they are collected here where the reasons can be read
 * together instead of accumulating at the top of `dispatch`.
 *
 * They arrive in two shapes and the split is a typing fact as much as a
 * narrative one. `constantAnswer` covers two *arguments* — an `ask` with no
 * question, and an `ask` whose question is about the source — whose commands
 * otherwise go on to load a config like any other.
 * `withoutConfig` covers whole commands, and narrows them out of the
 * union so that what is left in `dispatch` is exactly the set that has a
 * `--config` to read. `usage.ts` states the same fact from
 * the other side: `CONFIGLESS` is what keeps the flag off them, so a command
 * added to one list and not the other is offered a flag it will ignore.
 */

import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { EXIT_CLEAN, EXIT_OPERATOR, EXIT_REVIEW, OperatorError, type ExitCode } from '../exit.js';
import type { Parsed } from '../parse.js';
import type { SourceRequest } from './ask.js';
import type { Launch } from './daemon-run.js';
import type { Apart, Detach, HandBack } from './index-follow-ups.js';
import { writePieces } from '../json-pieces.js';

/** The commands that answer without loading a project configuration. */
export type Configless = Extract<
  Parsed,
  { command: 'watch' | 'daemon' | 'distill' | 'covering' | 'grow' | 'coverage' | 'layers' | 'restrictions' | 'review' | 'story' | 'index' | 'select' | 'shards' | 'reach' | 'trace' | 'view' | 'view live' | 'init' | 'prune' }
>;

export function withoutConfig(parsed: Parsed): parsed is Configless {
  return (
    parsed.command === 'watch'
    || parsed.command === 'daemon'
    || parsed.command === 'distill'
    || parsed.command === 'covering'
    || parsed.command === 'grow'
    || parsed.command === 'coverage'
    || parsed.command === 'layers'
    || parsed.command === 'restrictions'
    || parsed.command === 'review'
    || parsed.command === 'story'
    || parsed.command === 'index'
    || parsed.command === 'select'
    || parsed.command === 'shards'
    || parsed.command === 'reach'
    || parsed.command === 'trace'
    || parsed.command === 'view'
    || parsed.command === 'view live'
    || parsed.command === 'init'
    || parsed.command === 'prune'
  );
}

/**
 * Whether a daemon says the index holds every edit made before this question;
 * undefined where none runs, and for a command or a question that asks none.
 */
export async function daemonAnswer(parsed: Parsed, streams: Pick<Streams, 'err'>): Promise<boolean | undefined> {
  // The native command asked the daemon before it handed this question here.
  const asked = process.env['VARIANCE_DAEMON_CAUGHT_UP'];
  delete process.env['VARIANCE_DAEMON_CAUGHT_UP'];
  if (parsed.command !== 'ask' || parsed.question === undefined) return undefined;
  const [{ questionFor }, { GIT_READERS }] = await Promise.all([import('./asking.js'), import('./ask-source.js')]);
  const { source } = questionFor(parsed.question);
  // Git answers its own itself, from no index that could be behind.
  if (source === undefined || Object.hasOwn(GIT_READERS, source.name)) return undefined;
  if (asked !== undefined) return asked === 'yes';
  const { daemonCaughtUp, sourceIndexPath } = await import('@variance-authority/sense/source-index');
  return daemonCaughtUp(sourceIndexPath(process.cwd()), (line) => streams.err(line));
}

/**
 * What answers before the project is read, for the two arguments that ask it to.
 *
 * One is a constant this build carries rather than a reading of anything: an
 * agent finding out what it may ask has not reached a run to ask about, so
 * answering it with the config would be a refusal to hold a conversation on the
 * grounds that there is nothing to say yet.
 *
 * The other is a reading, of the one subject a config says nothing about. A
 * question about the source — what a package publishes, who imports a name —
 * is asked of the checkout under the working directory, and a checkout is
 * there whether or not anybody configured a visual suite in it. Refusing it for
 * want of `variance.config.json` would send a reader to write a file that has
 * no bearing on the answer.
 *
 * `comment --marker` is not one of them: the marker names the config's
 * `project`, so it is answered after the config is read, like any other answer
 * about a project.
 */
export async function constantAnswer(
  parsed: Parsed,
  streams: Pick<Streams, 'out' | 'err'>,
  compared: Pick<SourceRequest, 'unseen'> = {},
): Promise<ExitCode | undefined> {
  if (parsed.command !== 'ask') return undefined;
  const [{ askSource }, { questions }, { questionFor }, { unasked }] = await Promise.all([
    import('./ask.js'),
    import('./ask-questions.js'),
    import('./asking.js'),
    import('./ask-flagged.js'),
  ]);
  if (parsed.question === undefined) {
    unasked(parsed);
    streams.out(questions());
    return EXIT_CLEAN;
  }
  const { source } = questionFor(parsed.question);
  if (source !== undefined) {
    streams.out(await askSource({ ...parsed, question: parsed.question, ...compared, warn: (line) => streams.err(`${line}\n`) }));
    return EXIT_CLEAN;
  }
  // A question only a watcher answers reads no project either: the watcher
  // holds its whole subject, and an application used by hand has no visual
  // suite to have configured. It has no `report` arm, so `read` is never called.
  const question = questionFor(parsed.question);
  if (question.live !== undefined && question.report === undefined) {
    const [{ ask }, { VANTAGE_VARIABLE }] = await Promise.all([import('./ask.js'), import('@variance-authority/vantage')]);
    const at = parsed.at ?? process.env[VANTAGE_VARIABLE];
    const read = (): never => {
      throw new OperatorError(`\`${parsed.question}\` reads no report`);
    };
    streams.out(await ask({ ...parsed, ...(at === undefined ? {} : { at }), report: '', read, warn: (line) => streams.err(`${line}\n`) }));
    return EXIT_CLEAN;
  }
  return undefined;
}

/**
 * Where a command writes. `drained`, where a reader can lag, resolves once
 * what was written has been taken, `false` when the reader has gone.
 */
export interface Streams {
  out(text: string): void;
  err(text: string): void;
  drained?(): Promise<boolean>;
  detach?: Detach;
  apart?: Apart;
  /** Set by the program: this command line again, for what `variance daemon` runs. */
  launch?: Launch;
  /** Set in a process a run waits on: where its follow-ups go back to that run. */
  handBack?: HandBack;
}

/** Run one of them, each of which is about a suite rather than a project. */
export async function answerConfigless(
  parsed: Configless,
  streams: Streams,
): Promise<ExitCode> {
  switch (parsed.command) {
    // A watcher is about a suite, not about a project: it listens, holds what a
    // run says, and answers. Loading a config first would make it unstartable in
    // the directories somebody most wants to start one from — somebody else's
    // repository, a container, a checkout with no visual suite configured at all.
    case 'watch': {
      const { watch, watching: watchingLines } = await import('./watch.js');
      const watching = await watch();
      streams.out(watchingLines(watching.address));
      await watching.until;
      await watching.close();
      return EXIT_CLEAN;
    }

    // About a checkout, not a project: the index it keeps is read by questions
    // that need no config either.
    case 'daemon': {
      if (streams.launch === undefined) throw new OperatorError('`variance daemon` runs from the command line only');
      const { runDaemon } = await import('./daemon-run.js');
      const lifetime = new AbortController();
      for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => lifetime.abort());
      if (await runDaemon(process.cwd(), streams.launch, streams, lifetime.signal) !== 'busy') return EXIT_CLEAN;
      const { daemonPlaces, sourceIndexPath } = await import('@variance-authority/sense/source-index');
      streams.err(`A daemon already keeps the index of this checkout: ${daemonPlaces(sourceIndexPath(process.cwd())).hold}\n`);
      return EXIT_OPERATOR;
    }

    // Evidence named on the command line, and nothing else consulted: the paths
    // are the whole input, so a project that has never configured this tool can
    // still be handed a pair of files somebody else recorded.
    case 'distill': {
      if (parsed.format === 'jsonl') {
        const { distillRows } = await import('./distill.js');
        const { rows, unrecorded } = await distillRows(parsed);
        await writePieces(linesOf(rows), streams);
        if (unrecorded !== undefined) streams.err(`Not recorded: ${unrecorded.length === 1 ? 'suite' : 'suites'} ${unrecorded.join(', ')}.\n`);
        return EXIT_CLEAN;
      }
      const { distillFiles, distillPieces } = await import('./distill.js');
      await writePieces(distillPieces(await distillFiles(parsed), parsed.format), streams);
      return EXIT_CLEAN;
    }

    // `distill`'s reason again, with the path made optional. The index this
    // reads is written where a recorded run puts it, so the question an agent
    // asks most — which tests entered the line I am about to change — is one
    // flag long and needs nothing configured. Naming the file is still allowed,
    // for the run that happened somewhere else.
    case 'covering': {
      const [{ answerGaps, answerSays, coveringAnswer, formatCoveringAnswer }, { evidenceGapText }] = await Promise.all([
        import('./covering-suites.js'),
        import('./evidence-gap.js'),
      ]);
      try {
        const answer = await coveringAnswer(parsed);
        streams.out(formatCoveringAnswer(answer, parsed.format, Date.now(), parsed.page, parsed.asked));
        // Under `refs` stdout is a list a runner takes, so whose record it read, and the run that closes a gap, go to the person, on stderr.
        if (parsed.format === 'refs') {
          for (const says of answerSays(answer)) streams.err(`${says}\n`);
          for (const gap of answerGaps(answer)) streams.err(`${evidenceGapText(gap)}\n`);
        }
      } catch (error) {
        return reportRefusal(error, parsed, streams);
      }
      return EXIT_CLEAN;
    }

    // `covering`'s reason, asked of an area before a change: the records are
    // where the runs put them, and nothing runs.
    // Under `--closes` a rejected test is the agent's to delete or change: `1`.
    case 'grow': {
      if (parsed.closes !== undefined) {
        const [{ growClosed }, { formatGrowClosed }] = await Promise.all([import('./grow-closes.js'), import('./grow-closes-text.js')]);
        const closed = await growClosed({ ...parsed, closes: parsed.closes });
        streams.out(formatGrowClosed(closed, parsed.format));
        return closed.verdict === 'accepted' ? EXIT_CLEAN : EXIT_REVIEW;
      }
      const [{ grow }, { formatGrow }] = await Promise.all([import('./grow.js'), import('./grow-text.js')]);
      streams.out(formatGrow(await grow(parsed), parsed.format, parsed.limit));
      return EXIT_CLEAN;
    }

    // `covering`'s reason, counted over every region the suites loaded: the
    // records are where the runs put them, and a pull request's base is the
    // one its mainline published. The ratio decides nothing, so the exit is
    // clean whatever it says (ADR-0081).
    // `layers` observes and never gates: the exit is clean whatever moved.
    case 'layers': {
      const { layersOutput } = await import('./layers-command.js');
      streams.out(layersOutput(parsed));
      return EXIT_CLEAN;
    }

    // A fence: the exit is `1` when an import breaks a rule someone wrote.
    case 'restrictions': {
      const { restrictionsOutput } = await import('./restrictions-command.js');
      const said = await restrictionsOutput(parsed);
      streams.out(said.out);
      return said.code;
    }

    case 'coverage': {
      const [{ coverage }, { formatCoverage }, { textOver }] = await Promise.all([
        import('./coverage.js'), import('./coverage-text.js'), import('./coverage-over-text.js'),
      ]);
      try {
        streams.out(formatCoverage(await coverage(parsed, textOver), parsed.format));
      } catch (error) {
        return reportRefusal(error, parsed, streams);
      }
      return EXIT_CLEAN;
    }

    // `covering`'s reason, asked of the whole change at once and after the
    // suite: the recording and the list of runs beside it are where the run put
    // them. `--out` keeps the answer as files, because a workflow uploads it and
    // comments with it in steps that do not share this process's output.
    case 'review': {
      const [{ reviewWithCoverage }, { reviewFromRun }, { REVIEW_ARTIFACT }, { formatReview, reviewPieces }, { uncoveredVerdict }, { lostVerdict }] = await Promise.all([
        import('./review-evidence.js'),
        import('./review-from-run.js'),
        import('../review-args.js'),
        import('./review-text.js'),
        import('./review-scope.js'),
        import('./review-coverage.js'),
      ]);
      if (parsed.fromRun !== undefined) {
        const kept = await reviewFromRun({ run: parsed.fromRun, artifact: parsed.artifact ?? REVIEW_ARTIFACT, root: parsed.root });
        await writePieces(reviewPieces(kept, parsed.format), streams);
        return EXIT_CLEAN;
      }
      if (parsed.format === 'handover') {
        const { formatHandover, handover } = await import('./review-handover.js');
        streams.out(formatHandover(await handover(parsed)));
        return EXIT_CLEAN;
      }
      const answer = await reviewWithCoverage(parsed);
      if (parsed.out !== undefined) {
        await mkdir(parsed.out, { recursive: true });
        await writeFile(join(parsed.out, 'review.json'), reviewPieces(answer, 'json'));
        await writeFile(join(parsed.out, 'review.md'), formatReview(answer, 'markdown'));
      }
      await writePieces(reviewPieces(answer, parsed.format), streams);
      // After every output: the check goes red with the review already written.
      const verdicts = [
        ...(parsed.failOnUncovered === true ? [uncoveredVerdict(answer)] : []),
        ...(parsed.failOnLost === true ? [lostVerdict(answer.coverage ?? [], (file) => existsSync(resolve(parsed.root, file)))] : []),
      ];
      for (const line of verdicts.flatMap(({ said }) => said)) streams.err(`${line}\n`);
      return verdicts.some(({ failed }) => failed) ? EXIT_REVIEW : EXIT_CLEAN;
    }

    // `covering`'s reason, for one case instead of one line: a run writes the
    // story beside its recording when the variable asks, and whoever reads it
    // may be an agent in a checkout that configured this tool for nothing but
    // its test seam.
    case 'story': {
      const { formatStory, story } = await import('./story.js');
      streams.out(formatStory(await story(parsed), parsed.format));
      return EXIT_CLEAN;
    }

    // The step before `select` and `reach`, in the same repository and for the
    // same reason: it publishes what they read, and a pipeline that runs them
    // may have configured this tool for nothing else.
    case 'index': {
      const [{ followUpsOutput, fastIndexOutput, indexOutput }, { stepTicker }] = await Promise.all([
        import('./index-command.js'),
        import('./step-progress.js'),
      ]);
      // On stderr, beside the waiting lines: stdout is the answer a pipeline reads.
      const ticker = stepTicker((line) => streams.err(line), process.stderr.isTTY === true);
      // What could not be made is the operator's, told once every line is printed.
      let failed = false;
      const request = { cwd: process.cwd(), ...(parsed.noGit ? { noGit: true } : {}), progress: ticker.progress, failed: () => { failed = true; } };
      const waiting = (text: string): void => streams.err(text);
      try {
        if (parsed.followUps) streams.out(await followUpsOutput({ ...request, waiting, ...(streams.handBack === undefined ? {} : { handBack: streams.handBack }) }));
        else if (parsed.fastIndex) streams.out(await fastIndexOutput({ ...request, waiting }));
        else {
          // Waited on, under `--wait` and in CI, the follow-ups still run apart, so their memory never joins the walk's.
          const handed = parsed.wait || streams.detach === undefined ? (streams.apart === undefined ? {} : { apart: streams.apart }) : { detach: streams.detach };
          streams.out(await indexOutput({ ...request, waiting, ...handed }));
        }
      } finally {
        ticker.done();
      }
      return failed ? EXIT_OPERATOR : EXIT_CLEAN;
    }

    // `watch`'s reason, one step further out. This one is asked *by somebody
    // else's runner* — a plain `vitest`, a `jest`, a CI shell script — in a
    // repository that may have configured this tool for nothing else, and a
    // refusal to answer without a config would make the execution journal
    // unreachable from exactly the suites it was recorded from.
    //
    // Two streams, and the split is the safety property: stdout carries the skip
    // list and nothing else, so a command substitution cannot pick up a sentence
    // and hand it to a runner as a path; the explanation — including an
    // unmissable one when nothing was skipped — goes to stderr beside whatever
    // the runner prints next. `0` either way. An empty skip list is the answer
    // "run everything", which is a correct answer and not a failure.
    case 'select': {
      const [{ selectOutput }, { parseAtDistance }] = await Promise.all([import('./select-command.js'), import('./select-leg.js')]);
      const atDistance = parseAtDistance(parsed.atDistance);
      const said = await selectOutput({
        cwd: process.cwd(),
        format: parsed.format,
        ...(parsed.since === undefined ? {} : { since: parsed.since }),
        ...(parsed.ranAt === undefined ? {} : { ranAt: parsed.ranAt }),
        ...(parsed.noGit ? { noGit: true } : {}),
        ...(parsed.execution === undefined ? {} : { execution: parsed.execution }),
        ...(parsed.suite === undefined ? {} : { suite: parsed.suite }),
        ...(parsed.diff === undefined ? {} : { diff: parsed.diff }),
        ...(atDistance === undefined ? {} : { atDistance }),
      });
      streams.err(said.err);
      streams.out(said.out);
      return EXIT_CLEAN;
    }

    // `select`'s reason: asked by a CI job planning the shards a seam's runner
    // splits by, in a repository that may configure this tool for nothing else.
    case 'shards': {
      const [{ shardsOutput }, { parseAtDistance }] = await Promise.all([import('./shards-command.js'), import('./select-leg.js')]);
      const { command: _shards, atDistance: hops, ...asked } = parsed;
      const atDistance = parseAtDistance(hops);
      streams.out(await shardsOutput({ cwd: process.cwd(), ...asked, ...(atDistance === undefined ? {} : { atDistance }) }));
      return EXIT_CLEAN;
    }

    // `select`'s reason, with the streams carrying opposite risks. A skip list
    // that comes out short costs a suite; this list comes out as the suite, and
    // an empty one piped into `xargs` runs nothing and looks like a fast green
    // build. So `reach` has no short answer: either stdout holds every file the
    // diff reaches — the changed files among them, always — or the command
    // failed and wrote nothing at all.
    case 'reach': {
      const { reachOutput } = await import('./reach-command.js');
      const said = await reachOutput({
        cwd: process.cwd(),
        since: parsed.since,
        format: parsed.format,
        ...(parsed.wholeFiles ? { wholeFiles: true } : {}),
        ...(parsed.noGit ? { noGit: true } : {}),
      });
      streams.err(said.err);
      streams.out(said.out);
      return EXIT_CLEAN;
    }

    // The record as spans, read and printed; nothing runs. A recording with no
    // start offset prints an empty trace and says why on stderr.
    case 'trace': {
      const { traceOutput } = await import('./trace-command.js');
      const said = traceOutput({ cwd: process.cwd(), ...(parsed.suite === undefined ? {} : { suite: parsed.suite }) });
      streams.err(said.err);
      streams.out(said.out);
      return EXIT_CLEAN;
    }

    case 'view live': {
      const { serveLiveView } = await import('./view-live-server.js');
      const live = await serveLiveView(parsed, process.cwd(), { progress: (line) => streams.err(`view: ${line}\n`) });
      streams.err(live.err);
      streams.out(`${live.url}\n`);
      return EXIT_CLEAN;
    }

    // The record as one page to open; nothing runs. The command writes the
    // file and prints where it is.
    case 'view': {
      const { viewOutput } = await import('./view-command.js');
      const said = await viewOutput(parsed, process.cwd(), { progress: (line) => streams.err(`view: ${line}\n`) });
      streams.err(said.err);
      streams.out(said.out);
      return EXIT_CLEAN;
    }

    case 'init':
      streams.out((await import('./init.js')).initOutput(process.cwd()));
      return EXIT_CLEAN;

    // The cache is the repository's, named by its root config or by
    // `VARIANCE_AUTHORITY_CACHE`, and a checkout whose tests another runner
    // records has it whether or not a visual suite is configured.
    case 'prune': {
      const { pruneOutput } = await import('./prune-cache.js');
      const { text, exit } = await pruneOutput();
      streams.out(text);
      return exit;
    }
  }
}

/** One JSON line a row, each written as it is reached. */
function* linesOf(rows: Iterable<unknown>): Generator<string, void, undefined> {
  for (const row of rows) yield `${JSON.stringify(row)}\n`;
}

/** Both commands print the gap on stderr. Covering also gives it in JSON. */
async function reportRefusal(
  error: unknown,
  { command, format, root }: Pick<Extract<Configless, { command: 'covering' | 'coverage' }>, 'command' | 'format' | 'root'>,
  streams: Pick<Streams, 'out'>,
): Promise<never> {
  if (!(error instanceof OperatorError)) throw error;
  const { GapRefusal, evidenceGapText } = await import('./evidence-gap.js');
  const { TestFileRefusal } = await import('./covering-unloaded.js');
  const { kind } = error;
  const gap = error instanceof GapRefusal ? error.gap : undefined;
  const entered = error instanceof TestFileRefusal ? error.entered : undefined;
  if (format === 'json' && kind !== undefined) {
    const detail = command !== 'covering' ? {} : { ...(gap === undefined ? {} : { gap }), ...(entered === undefined ? {} : { entered }) };
    streams.out(`${JSON.stringify({ refused: kind, ...detail })}\n`);
  }
  if (gap === undefined) throw error;
  const directory = root === process.cwd() ? '' : ` from \`${root}\``;
  const retry = command === 'coverage' && gap.next.length > 0 ? `\nRun the fetch commands${directory} and then ask coverage again.` : '';
  throw new OperatorError(`${error.message}\n${evidenceGapText(gap)}${retry}`, { ...(kind === undefined ? {} : { kind }), cause: error });
}
