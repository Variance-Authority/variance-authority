import { dirname, join, resolve } from 'node:path';
import type { RunReport } from '@variance-authority/report';
import { VANTAGE_VARIABLE } from '@variance-authority/vantage';
import type { VantageReading } from '@variance-authority/vantage/attach';
import type { Unknown } from '../args.js';
import { asOperator } from '../as-operator.js';
import type { Crossing } from '../ask-args.js';
import { OperatorError } from '../exit.js';
import { argumentsOf, ignored, inputFor, invocationOf, questionFor, wordless, type Question } from './asking.js';
import { foundNothingAnswer, readWorkspaceForAnswer, refusalFooter, unopenedLine } from '@variance-authority/help';
import { containment, discover, intersection, RECORDED, search, type Help } from '@variance-authority/help/tools';
import { asOneQuestion } from '@variance-authority/sense/help-question';
import { snapshotLine } from '@variance-authority/sense/source-index';
import type { Taint } from '@variance-authority/sense/taint';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { cutFor, recordedFor, verbOf, type CostsSubject, type Reviewed, type ReviewTool, type Tool, type Tree } from '@variance-authority/mcp/tools';
import { flagged, unasked, type Flagged } from './ask-flagged.js';
import { intersectionInput } from './ask-intersection.js';
import { ASKED, record, recorded } from './ask-previous.js';
import { questions } from './ask-questions.js';
import { type Answering, discoverSource, GIT_READERS, intersectionSource, readChanged, readSource, readTaint, rootedSource, searchSource, wholeSource } from './ask-source.js';
import type { Here } from './share.js';

/**
 * `variance ask` — every answer `variance serve` gives an agent, with no agent
 * protocol in the way.
 *
 * The tools in `@variance-authority/mcp` are pure functions from a subject to a
 * paragraph, and the protocol around them is framing. That framing is not free
 * to the person who has to arrange it: an MCP server is a process the client
 * launches, configured in a file that belongs to the client rather than to the
 * project, and a great many of the places this product is useful — a CI job, a
 * sandboxed agent, a container with no editor in it, somebody else's harness —
 * cannot add one. A skill can be a file in the repository, and a skill's hands
 * are the shell.
 *
 * So this command exposes the same set of questions over the same functions.
 * Not a second implementation of them: every answer here is produced by a tool
 * out of `@variance-authority/mcp`, carried on the {@link Question} the reader
 * named, so what an agent reads through a pipe and what an agent reads from a
 * terminal cannot disagree.
 *
 * ## Three subjects, one set of questions
 *
 * A finished run is a file, so a question about it needs nothing arranged. A run
 * that is still going is memory in whatever was listening when it spoke, so a
 * question about it needs `variance watch` to have been listening and an address
 * to reach it at. `--at` is that address, defaulting to the same
 * `VARIANCE_AUTHORITY_VANTAGE` the suite was started with — the reader asks on
 * the string it already had to set.
 *
 * The checkout is the third. The tools `@variance-authority/help` serves read
 * the source tree under the working directory: what each package publishes,
 * who imports a name, where a thing somebody can only describe is declared.
 * `orient`, `slowest-tests`, `retried-tests` and `not-run` also read the latest recording. No config has
 * to exist, which is why they answer before one is read. They are here because `locate` is here:
 * a reader with a description and no name should not have to know whether the
 * names live in a report or in the code before they can ask.
 *
 * `diff` is the one question in both sets, because it is the same function over
 * either subject: what changed since the last time anybody looked. Pointed at a
 * watcher it is the progress question; pointed at nothing it is the rerun
 * question.
 *
 * ## What is deliberately not the same
 *
 * **The state.** An MCP connection holds the previous invocation's subject in
 * memory, because it is one process for as long as the agent is asking. A
 * command line is a new process per question, so `variance_diff` would have
 * nothing to compare and would answer "first invocation" forever. For a report
 * the subject is recorded beside it, in {@link ASKED}. For a watcher it is held
 * by the watcher, which is a process that already outlives the question. The
 * lifetime is the only thing that changed; the rule is the MCP one, unaltered —
 * one value, replaced after each successful answer, never after a listing or a
 * refusal.
 *
 * **The exit code.** A question is not a verdict. `variance run` and `variance
 * report` exit `1` when something needs review because a CI step reads them, and
 * an agent asking a dozen questions in a row would read a dozen failures. Every
 * answer here exits `0`; the run's verdict stays where it was decided.
 */

export interface AskRequest extends Crossing {
  /** The question. Absent lists them only when no question arguments are supplied. */
  readonly question?: string;
  /** The flags no question takes, each answered past and named beside the answer. */
  readonly unknown?: readonly Unknown[];
  /** Where a line about an ignored flag is said, beside the answer. Standard error when absent. */
  readonly warn?: (line: string) => void;
  readonly subject?: string;
  readonly subjects?: readonly string[];
  readonly component?: string;
  readonly rule?: string;
  readonly shape?: string;
  /** `--claims <path>`: the declaration, read and validated as `adjudicate` reads it. */
  readonly claims?: string;
  readonly test?: string;
  readonly state?: string;
  /** `--build <id>`: a review build, for the questions about what reviewers decided and flagged. */
  readonly build?: string;
  readonly file?: string;
  /** The importing file whose binding use lines to read. */
  readonly consumer?: string;
  /** `--element <name>`: whose recorded rows `describe` prints, by component, tag, role, name, text, attribute value or path. */
  readonly element?: string;
  readonly files?: readonly string[];
  /** `--area <id>`: the page of the code map `orient` prints. */
  readonly area?: string;
  /** `--since <window>`: how far back `concurrent` counts work as active. */
  readonly since?: string;
  /** `--roles <folder>`: what each file under it is for, as `orient` reads the code map's roles. */
  readonly roles?: string;
  /** `--declarations`: expand external dependency declarations for `orient --files`. */
  readonly declarations?: boolean;
  /** `--budget <tokens|none>`: override the default source-answer limit for `orient` line requests. */
  readonly budget?: number | 'none';
  /** `--name <name>`, `--package <name>`, `--subpath <subpath>`: what the source questions take. */
  readonly name?: string;
  /** `--line <file>:<line>`: the line `symbol` orders the declarations by. */
  readonly line?: string;
  readonly package?: string;
  readonly subpath?: string;
  readonly query?: string;
  readonly map?: string;
  /** The relation flags: the words naming what the thing sits by. At most one. */
  readonly under?: string;
  readonly above?: string;
  readonly inside?: string;
  readonly beside?: string;
  readonly leftOf?: string;
  readonly rightOf?: string;
  /** `--on <words>`: the surface a relation question is asked on. */
  readonly on?: string;
  /** `--from <path>`: a path to start at. Answers from what it reaches, before any ranking. */
  readonly from?: string;
  /** `--to <path>`: a path to arrive at. Answers from what reaches it, the other way along the imports. */
  readonly to?: string;
  /** A newline-delimited changed-file list that asks a source question for a new generation now. */
  readonly changedFile?: string;
  /** An addition-only Sense taint table for declarative module edges. */
  readonly taintFile?: string;
  /** `--story`: when each execution's functions ran and what they were handed, for `ran`. */
  readonly story?: boolean;
  /** `--over <time>`: only the cases that ran at least that long. */
  readonly over?: string;
  /** `--after <date>|<span>`: the first day `containment` and `landed` count, a date as `YYYY-MM-DD` or a span back from today such as `1w`. */
  readonly after?: string;
  readonly limit?: number;
  /** Rows a paged question skips. */
  readonly offset?: number;
  /** `--at <address>`: a running watcher, instead of the last report. */
  readonly at?: string;
  /** `--format json`: the answer as data. Only `search` and `containment` answer in it. */
  readonly format?: 'json';
  /**
   * The words typed after the question, as typed. A question about a finished
   * run or about costs reads them as reports, through `read` and `costs`; a
   * question that reads no report refuses them.
   */
  readonly reports?: readonly string[];
  /** The configured report. Names the directory the previous subject is kept in, or, when a line is read in its place, the kept copy does. */
  readonly report: string;
  /** The report to answer from — the configured one, or the shards the operator named. */
  readonly read: () => Promise<RunReport>;
  /** The directory of the report that named a subject, known once `read` answered; `undefined` when no report read names it. */
  readonly reportDirOf?: (subject: string) => string | undefined;
  /** Where the share is read from when the configured report is absent. Injected so a test need not move the process. */
  readonly here?: Here;
  /** How a watcher is read. Injected so the live path is testable without a socket. */
  readonly look?: (at: string) => Promise<VantageReading>;
  /** What each subject cost: the mainline's times, or the named reports'. Absent, `costs` is refused. */
  readonly costs?: () => Promise<CostsSubject>;
  /** What a review tool's call names, read from its deployment. Absent, every question about review is refused. */
  readonly review?: <Subject extends Reviewed>(tool: ReviewTool<Subject>, input: Readonly<Record<string, unknown>>) => Promise<Subject>;
  /** How the checkout is read. Injected so the source path is testable without a repository. */
  readonly source?: (root: string, options?: SourceReadOptions) => Promise<Sourced>;
}

/**
 * What a question about the code takes: every flag `ask` accepts, and nothing
 * about a run. Every flag rather than the seven these tools take, so a
 * `--subject` typed at `search` is named as ignored like it is everywhere else,
 * instead of being dropped on the way in without a word.
 */
export type SourceRequest = Flagged &
  Pick<AskRequest, 'source' | 'changedFile' | 'taintFile' | 'format' | 'reports' | 'unknown' | 'warn'> & {
  readonly question: string;
  /** `false` when `variance daemon` had the index compared for this question, as `ToolInvocation.unseen` says it of a call. */
  readonly unseen?: false;
};

export interface SourceReadOptions {
  readonly changed?: readonly string[];
  readonly taints?: readonly Taint[];
  /** Read only the published generation: never the checkout, at any age. Every question that names no changed file or taint. */
  readonly justAnswer?: boolean;
  readonly tree?: boolean;
}

/** A workspace, read once, and the tree its scan drew — folded only if a question names a path. */
export interface Sourced {
  readonly help: Help;
  readonly tree?: () => Tree | undefined;
}

/** One question, answered from the artifact or the watcher. Never re-runs and never renders. */
export async function ask(request: AskRequest): Promise<string> {
  if (request.question === undefined) {
    unasked(request);
    return questions();
  }

  const question = questionFor(request.question);
  if (question.source !== undefined) return askSource({ ...request, question: request.question });
  const ignore = ignoring(request);
  if (question.costs !== undefined) {
    const input = inputFor(question.costs, flagged(request), ignore, request.unknown);
    if (request.costs === undefined) throw new OperatorError('`costs` needs a config: the times are kept under its project');
    return `${question.costs.run(await request.costs(), input, invocationOf())}\n`;
  }
  if (question.review !== undefined) {
    const unknown = wordless(question.tool, request.unknown, request.reports);
    const input = inputFor(question.review, flagged(request), ignore, unknown);
    if (request.review === undefined) {
      throw new OperatorError(
        `\`${request.question}\` needs a config: it names the deployment and the share token that reads it`,
      );
    }
    return `${question.review.run(await request.review(question.review, input), input, invocationOf())}\n`;
  }
  if (request.changedFile !== undefined || request.taintFile !== undefined) {
    const flag = request.changedFile !== undefined ? '--changed-file' : '--taint-file';
    throw new OperatorError(`\`${flag}\` supplies source identity and can only be used with a source question`);
  }
  if (request.format === 'json') {
    throw new OperatorError(`\`${request.question}\` answers in text only; \`--format json\` is taken by \`search\` and \`containment\``);
  }

  // A question only a watcher answers reads no report, with a watcher or
  // without one, so the word is refused before the missing watcher is.
  const unknown = question.report === undefined ? wordless(question.tool, request.unknown, request.reports) : request.unknown ?? [];

  const input = await inputFrom(question, { ...request, unknown }, ignore);
  if (request.at !== undefined && question.live !== undefined) unread(question, request.at, request.reports);

  const answer =
    request.at !== undefined && question.live !== undefined
      ? await live(question.live, request, request.at, input)
      : await finished(question, request, input);

  return `${answer}\n`;
}

/**
 * One question about the code, answered from the index `variance index`
 * published for the working directory. Its own entrance because `dispatch` reaches it before a config is
 * read: a repository that has never configured a visual suite still has a
 * source tree, and this is the one set of questions that is about nothing else.
 */
export async function askSource(request: SourceRequest): Promise<string> {
  const tool = questionFor(request.question).source;
  if (tool === undefined) {
    throw new OperatorError(`\`${request.question}\` is about a run, not the source; ask it of a report`);
  }
  // `intersection` is the one source question whose words are its own: each
  // is a whole question, in quotes.
  const crossing = tool.name === intersection.name;
  const ignore = ignoring(request);
  const unknown = crossing ? request.unknown : wordless(tool, request.unknown, request.reports);

  // Refused before anything is read: a question that has no shape to give
  // would otherwise answer in prose to a caller about to parse it.
  if (request.format === 'json' && tool.name !== search.name && tool.name !== containment.name) {
    throw new OperatorError(`\`${request.question}\` answers in text only; \`--format json\` is taken by \`search\` and \`containment\``);
  }
  if (crossing) for (const { flag, typed } of unknown ?? []) ignored(tool, flag, typed, ignore);
  const input = crossing
    ? intersectionInput(request.reports ?? [], request, ignore)
    : inputFor(tool, flagged(request), ignore, unknown);
  const changed = request.changedFile === undefined ? undefined : await readChanged(request.changedFile);
  const taints = request.taintFile === undefined ? undefined : [await readTaint(request.taintFile)];
  // A question answers from the generation `variance index` published, at any
  // age and whatever was edited since: the one who edited knows it, and runs
  // `variance index`. Only a changed-file list or a taint, which ask for a new
  // generation by name, has one made; no other answer is compared with the checkout.
  const named = changed !== undefined || taints !== undefined;
  const reading: SourceReadOptions = {
    ...(changed === undefined ? {} : { changed }),
    ...(taints === undefined ? {} : { taints }),
    ...(named ? {} : { justAnswer: true }),
    ...(tool.wants?.(input) === true ? { tree: true } : {}),
  };
  const answering = await sourceAnswering(request, tool, input, reading);
  const unseen = (request.unseen ?? !named) || answering.unseen === true;
  // A refusal is the answer here, not a crash. Every one of them names what is
  // there instead — the packages, the doors, the name one letter away — and it
  // is thrown because that is the contract the tool shares with the wire, where
  // the protocol layer turns it into `isError`. Printed as a defect with a stack
  // under it, the one useful line is the one a reader cannot find. A name not
  // found is thrown the same way, and is printed as the answer it is.
  try {
    return rendered(request, answering, unseen);
  } catch (refusal) {
    const footer = [refusalFooter(answering.at, unseen), unopenedLine(answering.unopened, !unseen)].filter((line) => line !== undefined).join('\n');
    const found = foundNothingAnswer(refusal, undefined, answering.at, unseen);
    if (found !== undefined) return foundNothing(found, unopenedLine(answering.unopened, !unseen));
    throw refused(refusal, footer === '' ? '' : `\n\n${footer}`);
  }
}

function refused(refusal: unknown, footer: string): OperatorError {
  return new OperatorError(`${refusal instanceof Error ? refusal.message : String(refusal)}${footer}`, { cause: refusal });
}

/** A name the last reading did not find, written as `rendered` writes an answer: the text, then the lines under it. */
function foundNothing(answer: string, said: string | undefined): string {
  return `${said === undefined ? answer : `${answer}\n${said}`}\n`;
}

/** The reader each source question is answered from. */
async function sourceAnswering(request: SourceRequest, tool: Tool<Help>, input: Readonly<Record<string, unknown>>, reading: SourceReadOptions): Promise<Answering> {
  // `search` opens its own published file in place rather than the whole
  // value, which is most of what a large repository's question costs. The
  // answer is the tool's, over the same generation.
  const rooted = RECORDED.find((one) => one.name === tool.name);
  const git = GIT_READERS[tool.name];
  return request.source !== undefined ? await wholeSource(request.source, tool, input, reading)
    : tool.name === search.name ? await searchSource(process.cwd(), input, reading)
    : tool.name === discover.name ? await discoverSource(process.cwd(), input, reading)
    : tool.name === intersection.name ? await intersectionSource(process.cwd(), input, reading)
    : rooted !== undefined ? await rootedSource(rooted, process.cwd(), input)
    : git !== undefined ? await git(process.cwd(), input)
    : await wholeSource(readSource, tool, input, reading);
}

/** The answer as it is printed, read as one question: the source index is opened once however many readers it asks. */
function rendered(request: SourceRequest, answering: Answering, unseen: boolean): string {
  const at = answering.at;
  if (request.format === 'json') {
    // The generation is carried as a field rather than a footer line, and is
    // absent when the reading could not say when it was made.
    const data = asOneQuestion(() => answering.data?.());
    const unopened = answering.unopened === undefined ? {} : { unopened: answering.unopened };
    return `${JSON.stringify({ ...data, ...(at === undefined ? {} : { generatedAt: at, ...(unseen === false ? {} : { compared: false }) }), ...unopened }, undefined, 2)}\n`;
  }
  const answer = asOneQuestion(() => answering.answer());
  const dated = at === undefined ? answer : `${answer}\n${snapshotLine(at, unseen)}`;
  const said = unopenedLine(answering.unopened, unseen === false);
  return `${said === undefined ? dated : `${dated}\n${said}`}\n`;
}

/**
 * The workspace, through the same scan index a run's selection writes.
 *
 * The arrows the reading draws are kept for a question that names a path, so
 * `search --from` folds a tree from what was already scanned rather than walking
 * the repository a second time — the same arrangement the standalone
 * `variance-authority-help` binary makes, from the same cache.
 */
/** A question about a suite that is still going, asked of the process holding it. */
async function live(
  tool: NonNullable<Question['live']>,
  request: AskRequest,
  at: string,
  input: Readonly<Record<string, unknown>>,
): Promise<string> {
  // The watcher rotates its own previous reading as it hands this one over, so
  // there is nothing to record here and nothing left behind when this exits.
  const reading = await (request.look ?? (await import('./watch.js')).readVantage)(at);
  // `file` is a path, and a terminal, unlike the watcher, has a directory `./x` is read from.
  const file = input['file'];
  const asked = typeof file === 'string' && file !== '' ? { ...input, file: resolve(file) } : input;
  const root = repositoryRoot(process.cwd());
  const modules = await cutFor(tool, reading.state, asked, root);
  return tool.run(reading.state, asked, invocationOf({
    ...(reading.previous === undefined ? {} : { previous: reading.previous }),
    ...(modules === undefined ? {} : { modules }),
    root,
  }));
}

/** A question about a run that finished, asked of the report it left. */
async function finished(
  question: Question,
  request: AskRequest,
  input: Readonly<Record<string, unknown>>,
): Promise<string> {
  const tool = question.report;
  if (tool === undefined) throw noWatcher(question);

  // Read first: a report fetched from the share keeps its subject beside the
  // fetched copy, never beside `config.report`, where it would outlive nothing.
  const { report, path, says, opens } = await (await import('./report-source.js')).readingFor(request, input);
  const asked = join(dirname(path), ASKED);
  const previous = await recorded(asked);
  // A path is a fact about a tree, and this is the one side of the product that
  // is already standing in one. Read only for the questions that say they need
  // it — `wants` is the tool's answer about its own arguments — because it is a
  // walk of the repository and most questions name no path at all.
  const tree = tool.wants?.(input) === true ? await sourceTree() : undefined;
  // Shards name their files alike, so a record is read beside the report that named the subject.
  const { subject } = input;
  const beside = typeof subject === 'string' ? request.reportDirOf?.(subject) : undefined;
  const records = await recordedFor(tool, report, input, beside ?? dirname(path), opens);
  // A tool refuses by throwing: what was asked is at fault, so it is said without a stack.
  const answer = asOperator(() => tool.run(report, input, invocationOf({
    ...(previous === undefined ? {} : { previous }),
    ...(tree === undefined ? {} : { tree }),
    ...(records === undefined ? {} : { records }),
  })));

  // After the answer and only after it, which is the MCP rule verbatim: a
  // refused call must not become the thing the next diff compares against.
  await record(asked, report);
  return says === undefined ? answer : `${says}\n\n${answer}`;
}

/**
 * The tree `variance index` published for the working directory, as a question
 * about the source reads it: the checkout is neither scanned nor compared, and
 * the source index is not written. With nothing published, the refusal names
 * `variance index` rather than answering as though a tree had been read.
 */
async function sourceTree(): Promise<Tree | undefined> {
  let tree: Tree | undefined;
  await readWorkspaceForAnswer(process.cwd(), { justAnswer: true, tree: (drawn) => { tree = drawn; } });
  return tree;
}

/**
 * A live question asked with nowhere to ask it.
 *
 * The one refusal on this path, because a live question that reached the report
 * arm reached it for one reason: no address. Being told what is missing is the
 * whole of the help — nothing about `run-signals` says it needs a process to
 * have been started before the suite was, and a reader who has only ever asked
 * about reports has no reason to expect it.
 */
function noWatcher(question: Question): OperatorError {
  return new OperatorError(
    `\`${verbOf(question.tool)}\` is about a suite or an application that is still running, and needs a ` +
      'watcher to ask. Start one with `variance watch`, start what it watches with the ' +
      `\`${VANTAGE_VARIABLE}\` line it prints, then ask again — with \`--at <address>\`, or ` +
      `with \`${VANTAGE_VARIABLE}\` set in this shell too.`,
  );
}

/**
 * Refuse a report typed after a question a watcher answers, when the question
 * also reads a finished run — `diff`, which would read the word as a report
 * without the watcher — so the refusal says the watcher is why it went unread.
 */
function unread(question: Question, at: string, reports: readonly string[] | undefined): void {
  const word = reports?.[0];
  if (word === undefined) return;
  throw new OperatorError(
    `\`${word}\` is a report, and \`variance ask ${verbOf(question.tool)}\` was asked of the ` +
      `watcher at \`${at}\`, which reads none. Ask without \`--at\`, and without ` +
      `\`${VANTAGE_VARIABLE}\` set, to read the report.`,
  );
}

/** The flags the reader gave, keyed as the tool's schema names them. */
async function inputFrom(
  question: Question,
  request: AskRequest,
  ignore: (message: string) => void,
): Promise<Readonly<Record<string, unknown>>> {
  return inputFor(
    question.tool,
    {
      ...flagged(request),
      // The one argument that is a file rather than a word, read through the same
      // validation `variance adjudicate` reads it through — an agent that declared
      // its intent badly is told so once, in one wording. Only where the question
      // takes it: elsewhere it is a flag answered past, and its path is never read.
      claims: request.claims === undefined || !argumentsOf(question.tool).some((argument) => argument.property === 'claims')
        ? request.claims
        : await (await import('./adjudicate.js')).readClaims(request.claims),
    },
    ignore,
    request.unknown,
  );
}

/**
 * Where a question says what it answered without: each line beside the
 * answer, never in it, so the answer stays what a caller parses.
 */
function ignoring(request: Pick<AskRequest, 'warn'>): (message: string) => void {
  const warn = request.warn ?? ((line: string) => process.stderr.write(`${line}\n`));
  return (message) => warn(`variance: ${message}`);
}
