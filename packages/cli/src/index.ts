/**
 * `@variance-authority/cli` — the system as a command, and as a library.
 *
 * The package has a `bin`, but everything the `bin` does is exported here as
 * ordinary functions, and that is deliberate. A CLI whose logic is reachable only
 * by spawning a process can be tested only by spawning one, so the questions that
 * actually matter — *does this exit code mean what CI thinks it means*, *is this
 * skip reported* — become integration tests with a browser in them, which is to
 * say they stop being asked.
 *
 * The seams, in the order a reader meets them:
 *
 * - `config.ts` decides what a run is, from a file the operator wrote. Nothing is
 *   inferred from the network and nothing is downloaded, so the run's inputs are
 *   the ones in the repository.
 * - `exit.ts` decides the one integer CI reads, and keeps a verdict and a crash
 *   on different codes.
 * - `commands/run.ts` collects, settles what the cheap tiers can settle, renders
 *   only the residue, and writes a report that accounts for every subject —
 *   including the ones it did not observe, which is the failure this whole system
 *   exists to make impossible.
 * - `commands/report.ts` answers from that artifact and never re-runs.
 * - `commands/ask.ts` answers from it one question at a time, in the words
 *   `variance serve` gives an MCP client — the same functions, reached by a
 *   shell, because a great many places this is useful cannot host a server.
 * - `commands/merge.ts` makes N shard artifacts into one, and refuses the pairs
 *   that were never one run — which is what lets a sharded suite have a single
 *   exit code and a single pull-request comment.
 * - `commands/comment.ts` renders that same artifact as a pull-request body —
 *   report in, string out, no network and no clock, which is what lets the CI
 *   action shell out to `variance comment` instead of carrying a second
 *   renderer that would drift from this one.
 * - `commands/accept.ts` promotes an image the run already produced, and never
 *   produces one.
 * - `commands/doctor.ts` reports what this machine can observe, having observed
 *   it, and states the limit of its own font probe.
 */

export { parseConfig } from './config.js';
export { DEFAULT_REPORT_PATH } from './config-placement.js';
export { ConfigError } from './config-error.js';
export { loadConfig } from './config-load.js';
export type { Config } from './config.js';
export type { BaselinesConfig, DirectoryBaselines, LfsBaselines, RemoteBaselines } from './config-baselines.js';
export type {
  HistoryConfig,
  ListSubjects,
  ReviewConfig,
  StorybookSubjects,
  SubjectsConfig,
} from './config-sections.js';
export type { ParseOptions } from './config-values.js';

export {
  EXIT_CLEAN,
  EXIT_OPERATOR,
  EXIT_REVIEW,
  OPERATOR_ERROR_MARKER,
  OperatorError,
  exitFor,
  isOperatorError,
} from './exit.js';
export type { ExitCode, ReviewableReport } from './exit.js';

export { run } from './commands/run.js';
export { collectorPath, loadCollector, matchesGlob } from './commands/collector.js';
export { planList, planStorybook } from './commands/plan.js';
export { readCliRunReport, writeCliRunReport } from './commands/run-report.js';
export { recordOf } from './commands/record.js';
export { settle } from '@variance-authority/raster';
export { storeFor } from './commands/resources.js';
export { writeArtifactToDisk } from './write-artifact.js';
export type { CliRunReport } from './commands/run-report.js';
export type {
  Collected,
  Collector,
  CollectorContext,
  Plan,
  PlannedSubject,
  SubjectSource,
} from './commands/collector.js';
export type { NotObserved, NotObservedKind } from '@variance-authority/report';
export type { RunDeps, RunOptions } from './commands/run-context.js';
export type { Settlement } from '@variance-authority/raster';

export { formatReport } from './commands/report.js';
export type { ReportFormat, ReportOptions } from './commands/report.js';

export { ask } from './commands/ask.js';
export { ASKED } from './commands/ask-previous.js';
export { questions } from './commands/ask-questions.js';
export { QUESTIONS, argumentsOf, invocationOf, questionFor, takes } from './commands/asking.js';
export type { Argument, Question } from './commands/asking.js';
export { readVantage, watch, watching } from './commands/watch.js';
export type { Watching } from './commands/watch.js';
export type { AskRequest } from './commands/ask.js';

export { mergeReports } from './commands/merge.js';
export type { Shard } from './commands/merge.js';

export { accept, formatAcceptance, readCandidate } from './commands/accept.js';
export type {
  AcceptOptions,
  AcceptResult,
  Accepted,
  CandidateReader,
  Refused,
} from './commands/accept.js';

export { push } from './commands/push.js';
export { formatPush } from './commands/push-progress.js';
export type { PushDeps, PushOptions, PushResult, Withheld } from './commands/push.js';

export { serve } from './commands/serve.js';
export type { ServeOptions } from './commands/serve.js';

export { DEFAULT_LIMITS, renderComment } from './commands/comment.js';
export { commentMarker } from './commands/comment-marker.js';
export type { CommentLimits, CommentOptions } from './commands/comment.js';

export { doctor, fontProbeDocument } from './commands/doctor.js';
export { machineProbes } from './commands/doctor-probes.js';
export { exitForDiagnosis, formatDiagnosis } from './commands/doctor-report.js';
export type { Diagnosis, FontFinding, HistoryFinding, RendererFinding } from './commands/doctor.js';
export type { BaselineFinding, Partition } from './commands/doctor-baselines.js';
export type { DoctorProbes } from './commands/doctor-probes.js';

/**
 * The record a checkout measures a change from — its own, else its mainline's
 * as CI published it or as last fetched here, else the primary checkout's — for
 * a runner outside this CLI that reads it.
 */
export {
  layMainline,
  mainlinePassedOver,
  suiteBase,
  type MainlineLaid,
  type MainlinePassedOver,
} from './commands/suite-base.js';
/**
 * A sharded suite's shards landed on its record, and the landing said without
 * the reading: what a CI fan-in prints.
 */
export { landSuite } from './commands/journeys-command.js';
/**
 * The record `distill`, `covering` and `review` read for a suite, or for a
 * repository that declares none: the nearest that holds a run's cases, refused
 * as `unrecorded` when no run kept any. A script reading a record through the
 * sense readers starts here, so its numbers are the CLI's.
 */
export { recordedExecutionFile } from './commands/execution-input.js';
export type { SuiteBase, SuiteBaseOptions } from './commands/suite-base.js';
export { mainlineMissed, mainlineRead, primaryRead } from './commands/mainline-base.js';
export type { MainlineMissed, MainlineRecord } from './commands/mainline-base.js';

/**
 * The selection `variance select` prints, as the sets a runner's seam drops
 * from: `withTestSelection` in `@variance-authority/sense` reads it when
 * `VARIANCE_AUTHORITY_SINCE` is set.
 */
export { selectSuite } from './commands/select-command.js';
export { changeStart, suiteTimes, type TimesRequest } from './commands/suite-times.js';
export type { SuiteReading, SuiteRequest } from './commands/select-suite.js';
export type { Leg } from './commands/select-leg.js';

/**
 * The renderer the config asks for, from the package the config belongs to.
 *
 * Here rather than left to the caller so that composing a run needs one import
 * (ADR-0024): filling `deps.renderer` in with `createPlaywrightRenderer` means
 * knowing about the browser package, and means re-deciding `browser` and
 * `renderer` — two config fields — in every composition that does it.
 */
export { rendererFor, openRenderer } from './renderer.js';
