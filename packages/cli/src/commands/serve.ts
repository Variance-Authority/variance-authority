import { serve as serveTools } from '@variance-authority/mcp';
import { REPORTS } from '@variance-authority/mcp/protocol';
import {
  COSTS_TOOLS,
  REVIEW_TOOLS,
  type CostsSubject,
  type Reviewed,
  type ReviewTool,
  type Served,
  type Tool,
  type Tree,
} from '@variance-authority/mcp/tools';
import type { RunReport } from '@variance-authority/report';
import { readRunReport } from '@variance-authority/report/file';
import { caughtUp, foundNothingAnswer, generationSourceIndex, keptCurrent, outlived, readAgain, readWorkspaceForAnswer, workspaceGeneration } from '@variance-authority/help';
import { FROM_MAINLINE, HELP, HELP_TOOLS, RECORDED, UNCOMPARED_HELP, type Help } from '@variance-authority/help/tools';
import { refreshViews } from '@variance-authority/sense/commit-runs';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import type { Config } from '../config.js';
import { costsSubject } from './ask-costs.js';
import { measuredMainline } from './mainline-selected.js';
import { reviewSubject } from './ask-review.js';
import { reportSource } from './report-source.js';

/**
 * `variance serve` — the MCP surface, which is wiring and nothing else.
 *
 * The emptiness of this file is the design. Everything an agent can ask lives in
 * `@variance-authority/mcp` and `@variance-authority/help`: the tools are pure
 * functions from something already read to text, the protocol is a pure function
 * from a request to a response, and the transport is stream plumbing with no
 * decisions in it. If any of that were duplicated here to make the command "do
 * more", the two copies would answer differently and the agent's answer would be
 * the one nobody tested.
 *
 * **There is no option to make the server observe anything.** Every capability
 * this command could plausibly grow — re-run on demand, render a subject, refresh
 * a baseline — is work that belongs to the run, on the machine the run is pinned
 * to. A server that could render would render *here*, wherever here is, and
 * quietly answer questions about a machine that is not the one under test.
 *
 * What it does do is reload: the report is re-read on each request, so an agent
 * that fixes something, re-runs, and asks again is answered from the new report
 * rather than from the one loaded at boot. A stale report is how an agent ends up
 * confidently reporting a regression it has already fixed.
 *
 * ## One `ask`, and one server behind it
 *
 * The source questions are on this server too, from the same `HELP_TOOLS`
 * the CLI mounts on `variance ask`. A workspace that has this package needs
 * nothing from `@variance-authority/help`'s binary, over either transport, and
 * that is the point: two servers answering about one checkout is two connections
 * for the agent to hold and two readings to drift apart. The standalone binary
 * stays for the workspace that runs no visual suite and has no `variance`.
 *
 * Which half is read is decided by the question. A report is a file and is read
 * every request. A source question reads the last published workspace generation
 * until it expires or a newer one is published, as `readAgain` decides; each
 * `--just-answer` answer says it may miss later changes. A source
 * question a reused generation refuses, or whose named files changed since it,
 * is asked again of one read now, as `caughtUp` decides for both servers.
 * Producing a generation remains separate work. Neither half pays for the other.
 */

/** A run's report, and the workspace reading — whichever of them a question needed. */
interface Bench {
  readonly report: RunReport;
  /** Absent until a source question is asked; nothing else reads it. */
  readonly help?: Help;
  /** The mainline's subject costs, read when `variance_costs` is asked and at no other time. */
  readonly costs?: CostsSubject;
  /** Why they could not be read, in the sentence `variance ask costs` prints. */
  readonly costsRefused?: string;
  /** What one review tool's call asked for, read for that call and at no other time. */
  readonly review?: Reviewed;
  /** Why it could not be read, in the sentence `variance ask` prints for the same question. */
  readonly reviewRefused?: string;
  /** The mainline's tracking ref and remote, selected when a question measured from it is asked and at no other time. */
  readonly mainline?: { readonly ref: string; readonly remote: string };
  /** Why none was selected, in the sentence `variance ask` prints for the same question. */
  readonly mainlineRefused?: string;
  /** The line and commit the report was read from, when it came from the share. */
  readonly says?: string;
  /** `<kind> <name> at <commit>`: the line the report was read from, when it came from the share. */
  readonly from?: string;
}

/** The one tool whose answer is about the previous request's report as well as this one's. */
const COMPARES_PREVIOUS = 'variance_diff';

/** Every question about review, each read for the subject its own route answers. */
const REVIEWING: readonly ReviewTool[] = REVIEW_TOOLS;

const SOURCE_QUESTIONS: ReadonlySet<string> = new Set(HELP_TOOLS.map((tool) => tool.name));

/** The source questions measured from the mainline, which this host selects as `variance ask` does. */
const MEASURED: ReadonlySet<string> = new Set(FROM_MAINLINE.map((tool) => tool.name));

/**
 * One tool, over the half of the bench it is about.
 *
 * `previous` is projected with the subject, so the tool that compares two
 * requests still compares two reports rather than two benches; it was written
 * against a report and nothing here changes what it reads.
 */
function over<Inner>(
  tools: readonly Tool<Inner>[],
  half: (bench: Bench) => Inner | undefined,
  absent: string | ((bench: Bench) => string),
): readonly Tool<Bench>[] {
  // Not `files`: a file set is asked of a tool by another tool, over the inner
  // subject both already hold, never by the server over the bench.
  return tools.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...(tool.wants === undefined ? {} : { wants: tool.wants }),
    run: (bench: Bench, input: Readonly<Record<string, unknown>>, invocation?): string => {
      const inner = half(bench);
      if (inner === undefined) throw new Error(typeof absent === 'string' ? absent : absent(bench));
      // Set only for a question measured from the mainline, when none was selected.
      if (bench.mainlineRefused !== undefined) throw new Error(bench.mainlineRefused);
      const previous = invocation?.previous === undefined ? undefined : half(invocation.previous);
      return tool.run(inner, input, {
        ...(previous === undefined ? {} : { previous }),
        ...(invocation?.tree === undefined ? {} : { tree: invocation.tree }),
        ...(invocation?.root === undefined ? {} : { root: invocation.root }),
        ...(invocation?.unseen === undefined ? {} : { unseen: invocation.unseen }),
        ...(bench.mainline === undefined ? {} : { mainline: bench.mainline }),
      });
    },
  }));
}

const bench = (help: Served<Help>): Served<Bench> => ({
  name: REPORTS.name,
  version: REPORTS.version,
  tools: [
    ...over(REPORTS.tools, (bench) => bench.report, 'no run report was read').map((tool) => ({
      ...tool,
      // Every answer from a line says which line and commit it is about, so an
      // agent never mistakes CI's run for one made in this checkout. A
      // comparison made after this checkout's own run replaced a line's record
      // says what it compared with, because the other side is not this
      // checkout's.
      run: (bench: Bench, input: Readonly<Record<string, unknown>>, invocation?: Parameters<Tool<Bench>['run']>[2]): string => {
        const answer = tool.run(bench, input, invocation);
        if (bench.says !== undefined) return `${bench.says}\n\n${answer}`;
        const before = tool.name === COMPARES_PREVIOUS ? invocation?.previous?.from : undefined;
        return before === undefined
          ? answer
          : `report: this checkout's own run, compared with the report the previous answer read from ${before}.\n\n${answer}`;
      },
    })),
    // The mainline's times, as `variance ask costs` reads them with no report named.
    ...over(COSTS_TOOLS, (bench) => bench.costs, (bench) => bench.costsRefused ?? 'no subject costs were read'),
    // What review settled, as `variance ask` reads it: with the share token.
    ...over(REVIEWING, (bench) => bench.review, (bench) => bench.reviewRefused ?? 'nothing review settled was read'),
    ...over(
      help.tools,
      (bench) => bench.help,
      'the workspace could not be read, so the source questions cannot be answered',
    ),
  ],
  instructions: (bench) =>
    `${REPORTS.instructions?.(bench.report) ?? ''} ` +
    'The same connection answers questions about the source — what this repository ' +
    'publishes, where a name is declared, who imports it, which lines match a pattern ' +
    'in the files a path imports, which files and packages the words of a task are in, ' +
    'which third-party packages a location can use, which code the recorded tests ran around a file, ' +
    'and which recorded test files took longest — read from the checkout, ' +
    'with no run required. `variance_costs` says which files and subjects the suite spends its time on, ' +
    'from the times the mainline\'s last build published. `variance_decisions` lists what reviewers ' +
    'approved and rejected on the review surface, and `variance_concerns` which renders they flagged ' +
    'as suspect and why; both are read with the share token, which never decides.',
});

/** The set `variance serve` lists: the report tools, costs, review, then the source questions. */
export const SERVED: Served<Bench> = bench(HELP);
const UNCOMPARED_BENCH = bench(UNCOMPARED_HELP);

export interface ServeOptions {
  /**
   * The report to answer from. Defaults to the config's, and, when that is not
   * on disk, to the one the share holds for this checkout's branch or mainline.
   */
  readonly report?: string;
  /** The checkout the source questions read, and the tree a start point resolves against. */
  readonly root?: string;
  /** Use the last published workspace generation and never refresh it. */
  readonly justAnswer?: boolean;
}

/** Returns the stop function. The caller owns the process lifetime, not this. */
export async function serve(config: Config, options: ServeOptions = {}): Promise<() => void> {
  const root = options.root ?? process.cwd();
  const index = sourceIndexPath(root);
  // TODO: images are not fetched for a report read from a line, because a tool
  // answers synchronously; a path an answer prints opens only after `variance
  // ask` has fetched that subject's images.
  const source = options.report === undefined ? await reportSource(config, { cwd: root }) : { local: options.report };
  let path = 'local' in source ? source.local : source.path;
  let says = 'local' in source ? undefined : source.says;
  let from = 'local' in source ? undefined : `${source.line.kind} ${source.line.name} at ${source.commit}`;
  if (says !== undefined) process.stderr.write(`variance: ${says}\n`);

  // Read once before serving, so a path that is not a run report fails at
  // startup rather than on whichever request happens to arrive first. The
  // workspace is not read here: a connection that only ever asks about the run
  // should not pay for a scan it never uses.
  let report = await readRunReport(path);
  let help: Help | undefined;
  let tree: Tree | undefined;

  const readHelp = async (refreshAfterMs?: number): Promise<Help> => {
    let nextTree: Tree | undefined;
    const read = await readWorkspaceForAnswer(root, {
      index,
      justAnswer: options.justAnswer === true,
      ...(refreshAfterMs === undefined ? {} : { refreshAfterMs }),
      tree: (drawn) => {
        nextTree = drawn;
      },
    });
    help = read;
    tree = nextTree;
    return read;
  };

  const kept = keptCurrent(index, options.justAnswer === true);

  return serveTools<Bench>({
    input: process.stdin,
    output: process.stdout,
    served: options.justAnswer === true ? UNCOMPARED_BENCH : SERVED,
    unseen: kept.unseen,
    tree: () => tree,
    // The index the reading opened, so a question that names a name reads the generation it answers from.
    sourceIndex: (subject: Bench) => subject.help === undefined ? undefined : generationSourceIndex(subject.help, root, index),
    root,
    // A source question answered from a reused generation its named files
    // changed since, asked again of one read now. A refusal answers from the
    // generation it was refused from. `--just-answer` reads only what was
    // published, so its answer stands.
    ...(options.justAnswer === true ? {} : {
      again: async (asked: string | undefined, subject: Bench, started: number, input: Readonly<Record<string, unknown>>) => {
        const at = subject.help === undefined ? undefined : workspaceGeneration(subject.help);
        if (asked === undefined || !SOURCE_QUESTIONS.has(asked)) return undefined;
        return caughtUp(
          at,
          started,
          async (): Promise<Bench> => ({ ...subject, help: await readHelp(0) }),
          async (read = subject) => read.help !== undefined && await outlived(asked, read.help, input, { root, ...(tree === undefined ? {} : { tree }) }, started, subject.help),
        );
      },
      outlived: async (asked: string | undefined, input: Readonly<Record<string, unknown>>, bench: Bench, started: number) =>
        bench.help !== undefined && await outlived(asked, bench.help, input, { root, ...(tree === undefined ? {} : { tree }) }, started),
    }),
    // A source question's name nothing declares is the answer, said as
    // `variance ask` says it, dated by the generation it was refused from.
    answered: (thrown: unknown, bench: Bench, again, started) => {
      const at = bench.help === undefined ? undefined : workspaceGeneration(bench.help);
      return foundNothingAnswer(thrown, again, at, kept.outdated(again, at, started));
    },
    // Only the report, and the line it came from. `previous` serves the one
    // tool that compares this request with the last one, and it compares
    // reports; cloning a whole workspace reading on every successful call would
    // buy that comparison nothing.
    remember: (bench) => ({ report: structuredClone(bench.report), ...(bench.from === undefined ? {} : { from: bench.from }) }),
    subject: async (asked, input) => {
      if (says !== undefined) {
        // A line's record does not change under its digest. The checkout's own
        // run does, and the first one written replaces it for every request after.
        const own = await readRunReport(config.report).catch(() => undefined);
        if (own !== undefined) {
          report = own;
          path = config.report;
          says = undefined;
          from = undefined;
        }
      } else {
        try {
          report = await readRunReport(path);
        } catch {
          // A report that becomes unreadable mid-run — being rewritten, most
          // likely — must not take the server down. The previous one is stale,
          // not wrong.
        }
      }
      if (RECORDED.some((one) => one.name === asked)) await refreshViews(root).catch(() => undefined);
      if (asked !== undefined && SOURCE_QUESTIONS.has(asked)) {
        await kept.ask();
        try {
          const again = await readAgain(help, root, { index, justAnswer: options.justAnswer === true, refreshAfterMs: 60 * 60 * 1000 });
          if (again === true) await readHelp();
          else if (again === undefined) kept.unread('gone');
        } catch (failure) {
          // A workspace mid-edit — a manifest saved half-written, a file being
          // rewritten — must not take the server down. The previous reading is
          // stale, not wrong; the first one failing leaves nothing to answer
          // with, and the tool says so rather than this throwing at the
          // transport.
          kept.unread('unreadable');
          if (help === undefined) process.stderr.write(`variance: ${failure instanceof Error ? failure.message : String(failure)}\n`);
        }
      }
      // Read per request, like the report: the mainline moves while an agent asks.
      // A mainline with none is refused by the tool, never thrown at the transport.
      const costs = asked === COSTS_TOOLS[0].name
        ? await costsSubject(config, [], { cwd: root }).then(
          (read) => ({ costs: read }),
          (refused: unknown) => ({ costsRefused: refused instanceof Error ? refused.message : String(refused) }),
        )
        : {};
      // Selected per request, as `variance ask` selects it: the share or the remote's head can change.
      const mainline = asked !== undefined && MEASURED.has(asked)
        ? await measuredMainline(root).then(
          (mainline) => ({ mainline }),
          (refused: unknown) => ({ mainlineRefused: refused instanceof Error ? refused.message : String(refused) }),
        )
        : {};
      // Read for the window this call names, so a reversal made a minute ago is in it.
      const reviewing = REVIEWING.find((tool) => tool.name === asked);
      const review = reviewing !== undefined
        ? await reviewSubject(config, reviewing, input ?? {}).then(
          (read) => ({ review: read }),
          (refused: unknown) => ({ reviewRefused: refused instanceof Error ? refused.message : String(refused) }),
        )
        : {};
      return {
        report,
        ...(help === undefined ? {} : { help }),
        ...costs,
        ...review,
        ...mainline,
        ...(says === undefined ? {} : { says }),
        ...(from === undefined ? {} : { from }),
      };
    },
  });
}
