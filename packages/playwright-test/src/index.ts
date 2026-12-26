export { observe, createVariance } from './direct.js';
export { runOf, asRun } from './run.js';
export type { VarianceRun } from './run.js';
export type {
  CreateVarianceOptions,
  DirectObservationOptions,
  VarianceSession,
} from './direct.js';
export type { SnapshotCase } from './arranged.js';
export type { Evidence, Observed } from './evidence.js';
export { varianceFixtures } from './fixture.js';
export type { VarianceFixtures, VarianceRuntime, VarianceWorkerFixtures } from './fixture.js';
export { DEFAULT_STABILIZE } from '@variance-authority/core/format';
export { driveBeforeTest } from './drive.js';
export type { VarianceDriveFixtures } from './drive.js';
export type { VarianceOptions, InPlaceCaptureOptions, MaterializationOptions } from './options.js';
export { assertUnchanged, toBeUnchanged, varianceMatchers } from './matcher.js';
export type { UnchangedOptions } from './matcher.js';
export { AGENT, AGENT_VERSION, acquire } from './page-agent.js';
export type { Acquired, AcquireRequest, InstalledAgent } from './page-agent.js';
export { acquireFrom } from './acquire.js';
export { bundlePageAgent } from './bundle.js';
export { createExecutionRecorder } from './execution.js';
export { ownerOf, testOf } from './test-coordinate.js';
export type {
  EventDesk,
  VarianceEventFixtures,
  VarianceEventWorkerFixtures,
} from './events.js';
export type { VarianceEventsOptions } from './journey-origin.js';
export type { ExecutionRecorder } from './execution-recorder.js';
export type { ExecutionRecording } from './execution-recording.js';
export type { ObservedTest } from './test-coordinate.js';
export { SELECTION_REPORTER, withTestSelection } from './with-test-selection.js';
export type { PlaywrightSelectionConfig, TestSelection } from './with-test-selection.js';
export { runnerReprieve, varianceDesk, varianceVantageFixtures } from './vantage.js';
export type {
  DeskOptions,
  VarianceDesk,
  VarianceVantageFixtures,
  VarianceVantageWorkerFixtures,
} from './vantage.js';
export { varianceRendererFixtures } from './renderers.js';
export type { RendererPool, VarianceRendererFixtures, VarianceRendererWorkerFixtures } from './renderers.js';
export { varianceWireFixtures } from './wire.js';
export type { VarianceWireFixtures } from './wire.js';
export { CHROMIUM_RASTER_ARGS } from '@variance-authority/playwright/renderer';
