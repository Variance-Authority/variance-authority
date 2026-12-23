/**
 * `@variance-authority/sense/journal` — the same instrument, over a wire.
 *
 * The hosts in [the execution record](https://variance-authority.dev/docs/execution-record#what-each-host-records) write
 * the same structures, by the rule this file follows: *a browser needs a different transport, not a different
 * instrument.* A browser is the case that exists, and not the boundary this
 * draws. What the Vitest seam has and this does not is a recorder that ran the
 * instrumentation itself: there, the transform, the counters and the runner's
 * task tree are one process, so the block names are in memory and the runner
 * says who was executing. Here the evidence is **reported** — the names live in
 * whichever process ran the bundler, the counters live wherever the code ran,
 * and a driver joins them. That realm is usually a page. Nothing below requires
 * it to be: a journal is a probe recipe and a list of ordinals, and the one
 * thing asked of a driver is that it can evaluate.
 *
 * Three parts, and each is somebody's:
 *
 * 1. **The plugin** ({@link testSelectionProbes}, next door in `probes.ts` with
 *    the rest of the build half) belongs in the adopter's own build — an
 *    application's `vite.config.ts` or dev server; a Storybook takes it through
 *    the `@variance-authority/storybook-collector` addon. It instruments
 *    product source and hoists a collector in front of it. Its probes report the
 *    file and the digest of the text they were placed on, and nothing else is
 *    written down.
 * 2. **The collector** is a string, evaluated in the instrumented realm. No Node
 *    built-ins, no imports, no bundler assumptions — the same constraint that
 *    made the emitted runtime portable in the first place.
 * 3. **The join** ({@link recordExecution}) runs in the driver, once a subject
 *    has been observed, and turns *ordinals somebody else reported* into the
 *    coverage index every other consumer already reads.
 *
 * ## What a subject owns, and what it cannot
 *
 * A module's own initialization runs once per realm, for whichever subject
 * happened to be first. Attributing it to that subject would be a lie the shape
 * of a skipped test: edit a top-level constant and the three hundred stories
 * that also read it are not selected. So every region entered while a module
 * was evaluating — its root, a helper the top level called — is attributed to
 * **every subject the run drained**, over-including in the direction
 * [`selecting.md`](https://variance-authority.dev/docs/selecting) already argues for. The page
 * marks those regions itself ([`instrument`](../instrument/index.ts)); the
 * join only reads the mark.
 */

export { EXECUTION_GLOBAL } from './execution-global.js';
export {
  executionCollectorSource,
  testSelectionProbes,
  type ExecutedModule,
  type ExecutionCollector,
  type ExecutionJournal,
  type InstrumentingPlugin,
  type TestSelectionProbeOptions,
} from './probes.js';
export {
  testSelectionRule,
  type ProbesLoaderOptions,
  type TestSelectionRule,
  type TestSelectionRuleOptions,
} from './probes-rule.js';

export { moduleId } from './captured-modules.js';

/** Replacing one hook of a resolved Vite plugin, keeping its `order` and `filter`. */
export { afterHook, type AfterHook, type HookedPlugin } from './plugin-hooks.js';

/** Where the probes go: after the project's transforms, or ahead of them. */
export type { ProbePlacement } from './instrumented-modules.js';

// What a driver observed, and how a run recorded by several processes is
// joined: both are the journal seam's surface, and neither is this file's
// subject, which is the one call that turns a journal into the index.
export {
  enterModules,
  enteredModules,
  joinObservations,
  modulesEntered,
  type EnteredModules,
  type ObservedCase,
  type ObservedSubject,
} from './observed.js';
export { projectsLeftOut } from './left-out.js';
export type { ObservedEyes } from './eyes-record.js';
export type { ObservedAttempt } from './attempts-record.js';
export type { CheckedAttempt, ChecksScope } from './checks-record.js';
export { listenForPreconditions, type PreconditionListener, type PreconditionStanding } from './precondition-listener.js';
export {
  STAGE_VARIABLE,
  closeStage,
  foldStage,
  openStage,
  stageExecution,
  stagingDirectory,
  type StagedExecution,
} from './stage.js';
export { answerStarted, watchStarted } from './started-attempts.js';
export { startedByPath } from './started-run.js';
export { claimPageSource, drainExecution, type EvaluatingPage } from './drain.js';
// The driver's half of a journey. It opens a socket, so it is here, beside the
// recorders, and not on the bundle-safe `journey` entry a Worker imports.
export {
  SETTLING_MS,
  driveJourneys,
  type JourneyCookie,
  type JourneyDriver,
  type MintedJourney,
} from './journey-driver.js';
// One row per subject a visual run drove, page and heads joined: the recorder
// a story run and a page run share.
export {
  createSubjectRecorder,
  type SubjectNote,
  type SubjectRecorder,
  type SubjectRecording,
  type SubjectSurface,
} from './subject-recorder.js';

export { recordChecks } from './checks-landing.js';
export {
  preconditionOf,
  recordExecution,
  type ExecutionRecord,
  type RecordExecutionOptions,
} from './record-execution.js';
