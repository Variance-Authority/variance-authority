import type { EyesArchive } from '@variance-authority/eyes';
import type { PresentationReport } from '@variance-authority/presentation';
import type { VantageState } from '@variance-authority/vantage';
import type { ObservabilitySubject } from './observability-subject.js';
import { adjudicate } from './tools/adjudicate.js';
import { changelog } from './tools/changelog.js';
import { changes } from './tools/changes.js';
import { composition } from './tools/composition.js';
import { describe } from './tools/describe.js';
import { diff, diffState, type StateDifference } from './tools/diff.js';
import { explain } from './tools/explain-verdict.js';
import { findings } from './tools/findings.js';
import { locate } from './tools/locate.js';
import { summarize } from './tools/summary.js';
import { attention } from './tools/attention.js';
import { costs } from './tools/costs.js';
import { concerns } from './tools/concerns.js';
import { decisions } from './tools/decisions.js';
import { distillTool, observability } from './tools/observability.js';
import { presentations, type PresentationEvidence } from './tools/presentations.js';
import { scenarios, type ScenarioEvidence } from './tools/scenarios.js';
import { ran } from './tools/ran.js';
import { runSignals } from './tools/run-signals.js';
import { self } from './tools/self.js';
import { testSignals } from './tools/test-signals.js';
import { waiting } from './tools/waiting.js';
import { NO_ARGS, stringArg, type Tool } from './tools/tool.js';
import { trace } from './tools/trace-component.js';
import { variations } from './tools/variations.js';

/**
 * The tools, as pure functions over a run report.
 *
 * Separated from the transport deliberately. A tool implementation tangled into
 * a JSON-RPC handler can only be exercised by speaking JSON-RPC at it, and the
 * interesting question — *does this answer help an agent fix the thing?* — then
 * becomes the hardest thing in the package to ask.
 *
 * Every answer is text, and the shape of that text is the product. An agent does
 * not benefit from a JSON blob it has to interpret; it benefits from the same
 * sentence a person would want, with a file path on the end. So these read like
 * the report does: cause first, collateral counted, and a path an editor opens.
 *
 * `variance_adjudicate` is the one tool that takes evidence *in*. It follows
 * `summary` and `changes` because it needs nothing they printed and everything
 * they cannot supply: an agent's own account of what it was doing. The other report tools
 * answer *what changed*; this one answers *what changed against what you claimed*, and
 * its third arm — declared, and did not happen — is the only thing here that can
 * catch an edit which never landed. An agent that has just edited something
 * should call it before `describe`, and an agent reviewing somebody else's run
 * has nothing to declare and should skip it.
 *
 * One tool per module under `./tools/`, and this file is the list. Each answer is
 * a paragraph somebody argued about, and the arguments do not compose — the
 * reason the summary refuses to say "nothing to review" has nothing to do with
 * the reason findings are grouped by rule — so they are read, and edited, one at
 * a time. What stays here is the only thing that is genuinely about the set:
 * the order, which is the order `tools/list` announces them in and therefore the
 * order an agent meets them in. `variance_summary` is first because every report
 * tool takes an argument it printed. `variance_diff` sits beside it as the session
 * question, and `variance_changes` follows because it
 * is the one that decides how many of the rest get called: an agent that walks
 * forty changed subjects one at a time spends forty calls learning what one call
 * says, which is *three things happened and one of them explains thirty-one*.
 *
 * `variance_composition` follows `adjudicate`, and the boundary it sits on is
 * the one worth seeing: the first eight answer about the *suite* and the last four narrow to a
 * subject. It goes after `changes` rather than before because the two reshape
 * the same run along different axes and only one of them is about this run's
 * diff — `changes` says which decisions there are, and this says which component
 * and which caller is behind one, including when the answer is *nothing in this
 * run*.
 *
 * `variance_locate` follows `composition` because it is the door into it. Every
 * tool from here on takes a subject id, and on a suite too large for
 * `variance_summary` to be read the id is the one thing an agent does not
 * hold; it holds a description. This is the only tool here whose answer is a
 * list of ids and nothing else — no verdict, no pixel, no file — because a
 * ranked orientation is allowed to be wrong at the top in a way a finding is
 * not, and the answer is shaped so that being wrong costs one more call.
 *
 * `variance_variations` follows it, on the same axis and one step further out. Both
 * compare this run to itself; `composition` compares subjects that were never
 * meant to differ, and this compares the ones that were. It is the only tool here
 * whose answer is not, in any reading, a finding — which is why it is neither
 * earlier (an agent triaging a visual diff would spend a call learning that a dark story
 * is dark) nor omitted (when a change *is* to a flagged component, what the flag
 * does is the first thing the reviewer does not know).
 *
 * `variance_changelog` closes the suite-level group because it is the only tool
 * here that is not about the run. The other report tools describe what a run observed;
 * this one describes what *accepting* it would write down, and that answer is
 * the last thing an agent needs before it proposes a command. Its position is
 * also a claim about when it stops being useful: after acceptance there is
 * nothing to preview, because the record exists and `git log` has it.
 *
 * It is the second tool whose answer changes with the agent's own input, and
 * unlike `adjudicate` the input is not evidence — it is the selection, the same
 * one `accept` takes. That is why it must not be earlier: an agent that has not
 * yet read `changes` has no shape to ask about, and would be told what `--all`
 * records before knowing whether `--all` is what it wants.
 */

export type { FileSet, Served, Tool, ToolInvocation } from './tools/tool.js';
// The tree a start point is resolved against, exported for the hosts that have
// a repository to read: a tool cannot walk one, so somebody outside has to.
export { publishedTreeOf, readTree, treeOf, type Chains, type Link, type Tree, type TreeOptions } from './tools/tree.js';
export { encodeSourceTree } from './tools/source-tree-format.js';
// `treeOf` takes these, so a host that builds a tree out of a scan it already
// ran has to be able to name them. Exporting the function without its argument
// type left that host reaching into `core` for one word.
export type { FileRecord } from '@variance-authority/core/relate';
// Turning what a caller wrote into files the tree holds, for every tool that
// takes a path. The rule about what a path means is one rule and belongs in one
// place; a second server inventing its own would make `src/billing/` mean two
// things in one agent's afternoon.
export {
  entryPoints,
  pathsOf,
  refusalFor,
  saysStartPoint,
  startPointArg,
  START_POINT_SCHEMA,
  type EntryPoints,
} from './tools/start-point.js';
export type { StateDifference };

// The tool-authoring contract, not an implementation detail of this set. A
// server over another subject writes tools against the same interface, and the
// first thing any tool does with a model's argument is refuse it or narrow it.
export { NO_ARGS, stringArg };
// A host's half of a tool that names regions: the modules it asked for, cut from the checkout.
export { cutFor } from './tools/cut.js';
export { recordedFor } from './tools/recorded.js';
export type { CutModule, CutModules, CutRegion } from './tools/tool.js';
export { notObservedSentence } from './tools/subject.js';
// A long part of an answer, capped and counted the same way in every server.
export { cappedRows } from './tools/capped.js';
// How many rows a listing shows, read and refused the same way in every server.
export { countOf, limitOf, nextPage, notShown, notShownPast, OFFSET_SCHEMA, pageAt, pageOf, paged, type Page, type Rows } from './tools/limit.js';
// How rare a word is in a population, the one integer every word ranking multiplies by a field weight.
export { heldWeight, rarity, saturation } from './tools/rarity.js';
// How an answer names an input, a tool or a question, on the surface it was asked on.
export { flagOf, shellWord, spellingOf, verbOf, type Spelling } from './tools/spelling.js';
export { conjoined } from './tools/locate-print.js';
export { diffState };

/**
 * The tool set for a watcher attached to a suite that is still running.
 *
 * The first subject that is not a thing somebody produced. The report tools
 * answer about a run that finished; these answer about a run *in flight*, held in
 * the memory of the process answering, and gone when it exits.
 *
 * `variance_self` is first because it is the only one that answers before a run
 * has started, and because the failure it names — a suite started without the
 * variable, reporting nowhere — makes every other answer here empty in a way
 * that reads like a quiet suite. The listing is second for the reason
 * `variance_summary` leads the report tools: the tool after it takes an
 * argument it printed. `variance_diff` is last rather than second, because on a
 * live subject it is not the session question but the *progress* question —
 * what the suite did between two asks — and that is only worth asking once a
 * reader knows what they are watching.
 */
export const VANTAGE_TOOLS = [
  self,
  runSignals,
  waiting,
  testSignals,
  ran,
  diff as Tool<VantageState>,
] as const;

/** Look up one live-run tool without widening it to the visual-report subject. */
export function vantageToolByName(name: string): Tool<VantageState> | undefined {
  return VANTAGE_TOOLS.find((tool) => tool.name === name);
}

/**
 * The report tools, in the order argued above.
 *
 * Exported as a list, and not only through `toolByName`, because `variance ask`
 * offers the same twelve questions from a shell to the agents that cannot host a
 * server. A set enumerated on that side would be short by one the day a tool is
 * added here, and short in the direction nobody checks: the CLI would keep
 * working and would quietly be a smaller product than the connection.
 *
 * The order carries across for the same reason it exists — `variance_summary`
 * prints the ids every other tool takes, so it is first wherever the list is read.
 */
export const TOOLS: readonly Tool[] = [
  summarize,
  diff,
  changes,
  adjudicate,
  composition,
  locate,
  variations,
  changelog,
  describe,
  findings,
  trace,
  explain,
];

export function toolByName(name: string): Tool | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/** Full presentation graphs supplied by the caller, independent of report projections. */
export const PRESENTATION_TOOLS = [
  presentations,
  diff as Tool<PresentationEvidence>,
] as const;

export function presentationToolByName(name: string): Tool<readonly PresentationReport[]> | undefined {
  return PRESENTATION_TOOLS.find((tool) => tool.name === name);
}

/** Test attention captured synchronously while DOM nodes still have attribution. */
export const EYES_TOOLS = [attention, diff as Tool<EyesArchive>] as const;

export function eyesToolByName(name: string): Tool<EyesArchive> | undefined {
  return EYES_TOOLS.find((tool) => tool.name === name);
}

/**
 * What each subject cost the run that timed it. Its own subject, because the
 * costs worth reading are the mainline's — published beside the suite index by
 * the last build — and no report a reader has open holds them.
 */
export const COSTS_TOOLS = [costs] as const;
export type { CostsSubject, SubjectCost } from './tools/costs.js';

/**
 * What review settled on a review deployment, and what reviewers suspect. Its
 * own subject, because a decision or a concern is a fact about the deployment
 * rather than about a run, and the host reads it with the share token — which
 * reads, and never decides. Each tool names the route it is read from, so a
 * host reads every one the same way.
 */
export const REVIEW_TOOLS = [decisions, concerns] as const;
export { concernsQuery } from './tools/concerns.js';
export type {
  ConcernsQuery,
  ConcernsSubject,
  ReviewConcern,
  ReviewConcernEvent,
  ReviewConcernRegion,
  ReviewConcernState,
  ReviewConcernTally,
} from './tools/concerns.js';
export { decisionsQuery } from './tools/decisions.js';
export type { DecisionsQuery, DecisionsSubject, ReviewDecision, ReviewDecisionEntry } from './tools/decisions.js';
export type { Reviewed, ReviewTool } from './tools/review.js';

/** Retained scenario executions, including witnessed Arrange state and Act outcomes. */
export const SCENARIO_TOOLS = [scenarios, diff as Tool<ScenarioEvidence>] as const;

export function scenarioToolByName(name: string): Tool<ScenarioEvidence> | undefined {
  return SCENARIO_TOOLS.find((tool) => tool.name === name);
}

/**
 * Every independently supplied observability domain behind one MCP connection.
 *
 * Native tools are lifted without changing their answers. A missing field is a
 * tool error, not an empty subject, and previous invocation state is projected
 * through the same field before a native diff sees it.
 */
export const OBSERVABILITY_TOOLS: readonly Tool<ObservabilitySubject>[] = [
  observability,
  ...TOOLS.filter((tool) => tool.name !== 'variance_diff').map((tool) =>
    lift(tool, 'visual/report', (subject) => subject.report)),
  ...PRESENTATION_TOOLS.filter((tool) => tool.name !== 'variance_diff').map((tool) =>
    lift(tool, 'presentation readings', (subject) => subject.presentations)),
  ...VANTAGE_TOOLS.filter((tool) => tool.name !== 'variance_diff').map((tool) =>
    lift(tool, 'live journey/events', (subject) => subject.vantage)),
  ...EYES_TOOLS.filter((tool) => tool.name !== 'variance_diff').map((tool) =>
    lift(tool, 'Eyes attention', (subject) => subject.eyes)),
  distillTool,
  ...SCENARIO_TOOLS.filter((tool) => tool.name !== 'variance_diff').map((tool) =>
    lift(tool, 'scenario AAA', (subject) => subject.scenarios)),
  diff as Tool<ObservabilitySubject>,
];

export function observabilityToolByName(name: string): Tool<ObservabilitySubject> | undefined {
  return OBSERVABILITY_TOOLS.find((tool) => tool.name === name);
}

function lift<Subject>(
  tool: Tool<Subject>,
  domain: string,
  read: (subject: ObservabilitySubject) => Subject | undefined,
): Tool<ObservabilitySubject> {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema,
    ...(tool.wants === undefined ? {} : { wants: tool.wants }),
    ...(tool.cuts === undefined
      ? {}
      : {
          cuts: (subject: ObservabilitySubject, input: Readonly<Record<string, unknown>>) => {
            const evidence = read(subject);
            return evidence === undefined ? new Map<string, readonly string[]>() : tool.cuts!(evidence, input);
          },
        }),
    ...(tool.records === undefined
      ? {}
      : {
          records: (subject: ObservabilitySubject, input: Readonly<Record<string, unknown>>) => {
            const evidence = read(subject);
            return evidence === undefined ? undefined : tool.records!(evidence, input);
          },
        }),
    run(subject, input, invocation) {
      const evidence = read(subject);
      if (evidence === undefined) {
        throw new Error(`${domain} evidence is unavailable to this MCP connection`);
      }
      // What the host read for the call travels with it; only the previous subject is projected.
      const { previous: before, ...host } = invocation ?? {};
      const previous = before === undefined ? undefined : read(before);
      return tool.run(evidence, input, { ...host, ...(previous === undefined ? {} : { previous }) });
    },
  };
}
