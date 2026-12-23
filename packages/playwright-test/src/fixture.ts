import type {
  Fixtures,
  Locator,
  Page,
  PlaywrightTestArgs,
  PlaywrightTestOptions,
  PlaywrightWorkerArgs,
} from '@playwright/test';
import { hashComponents, overlaySourceIndex } from '@variance-authority/core/attribute';
import { blackBoxRefusal, documentDigest } from '@variance-authority/core/format';
import { normalize } from '@variance-authority/core/rules';
import type { CaptureArtifact } from '@variance-authority/core';
import type { SourceIndex } from '@variance-authority/core/attribute';
import type { SemanticSnapshot, SubjectRef } from '@variance-authority/core/format';
import {
  observeAgainstBaseline,
  observeCaptureAgainstBaseline,
  packSnapshot,
} from '@variance-authority/observe';
import { createDeclarationReader, type DeclarationReader } from '@variance-authority/playwright';
import { settle, type BaselineKey, type RasterStore, type Renderer } from '@variance-authority/raster';
import { suspenseRefusal } from '@variance-authority/react';
import { accepted, adopts } from './accepted.js';
import type { MaterializationOptions, VarianceOptions } from './options.js';
import { bundlePageAgent } from './bundle.js';
import { checkoutStore } from './render-cache.js';
import { acquireFrom, refocusAfter } from './acquire.js';
import { workerLanding } from './worker-landing.js';
import { baselineKeyOf, runOf, subjectFromRun, viewportOf, type VarianceRun } from './run.js';
import { regionOf, settledCapture } from './in-place.js';
import { varianceCompletedFixtures, type VarianceCompletedFixtures } from './completed.js';
import { varianceDocumentFixtures, type VarianceDocumentFixtures } from './documents.js';
import { journeyOrigin } from './journey-origin.js';
import { arrangedText, snapshotCaseOf, type SnapshotCase } from './arranged.js';
import { withEvidence, type Observed } from './evidence.js';
import { engineOf, promote } from './promote.js';
import { createExecutionRecorder } from './execution.js';
import type { ExecutionRecorder } from './execution-recorder.js';
import type { ExecutionRecording } from './execution-recording.js';
import {
  varianceEventFixtures,
  type VarianceEventFixtures,
  type VarianceEventWorkerFixtures,
} from './events.js';
import { runnerReprieve, varianceDesk, varianceVantageFixtures } from './vantage.js';
import type { VarianceDesk, VarianceVantageFixtures, VarianceVantageWorkerFixtures } from './vantage.js';
import { varianceWireFixtures, type VarianceWireFixtures } from './wire.js';
import { recordsNothing, startedBySpec } from './started.js';
import { startWorker } from './worker-journey.js';
import { varianceDriveFixtures, type VarianceDriveFixtures } from './drive.js';
import {
  varianceRendererFixtures,
  type VarianceRendererFixtures,
  type VarianceRendererWorkerFixtures,
} from './renderers.js';
import { playwrightStanding } from './preconditions.js';
import { AGENT, type AcquireRequest } from './page-agent.js';
import { keptRaster } from '@variance-authority/store/keep';

/**
 * The optional Playwright fixture parts, for a suite that already owns a shared
 * extension module.
 *
 * What makes this cheaper than the CLI's collector is that **the adopter's test
 * body already is the collector.** `variance run` needs one because it has to
 * mount a project's components and cannot know how; a Playwright test has
 * navigated, mounted and waited before this fixture is reached. What is left is
 * the half this project does own — acquire, render, compare, attribute.
 *
 * Two decisions here are load-bearing rather than plumbing.
 *
 * **The subject is a `Locator`, never a `Page`.** A subject is a subtree, and
 * pruning is what makes the comparison affordable and the report assignable
 * (ADR-0003: 1010 rules parsed, 1 reached the normalizer). Handed a page, pruning
 * has nothing bounded to prune against and every rule the application loaded is
 * in the comparison.
 *
 * **The renderer paints the acquired document; `locator.screenshot()` is not
 * used.** The browser is right there and screenshotting it is one line, which is
 * exactly why the turn is marked. A live-page screenshot has no
 * {@link Renderer.identityFor} behind it — nothing painted it that can say which
 * machine, which scale, which font stack — and deriving a store key caller-side
 * is the drift that interface exists to prevent. The cost is that the subject is
 * painted twice, once by the application and once from its document; what is
 * bought is a baseline any machine can reproduce from the document, including one
 * two networks away.
 */

/** The fixtures a test holds: `base.extend`'s first type, beside {@link VarianceWorkerFixtures}. */
export interface VarianceFixtures
  extends VarianceEventFixtures,
    VarianceVantageFixtures,
    VarianceCompletedFixtures,
    VarianceDocumentFixtures,
    VarianceDriveFixtures,
    VarianceRendererFixtures {
  /**
   * Observe one subtree against its stored baseline — and, on the same name, the
   * two calls that let a test be looked at while it runs.
   *
   * One identifier rather than two, because a test author asking to be seen is
   * not doing a second kind of thing: `variance(heading)` is what this suite
   * checks, `variance.snapshot()` and `await variance.observe()` are what it
   * says while checking it. A second fixture would mean a second thing to
   * destructure before writing the one line somebody needs at two in the
   * morning.
   */
  readonly variance: ((locator: Locator, options?: VarianceOptions) => Promise<Observed>) &
    VarianceDesk;
}

/** The fixtures a worker holds across its tests: `base.extend`'s second type, beside {@link VarianceFixtures}. */
export interface VarianceWorkerFixtures
  extends VarianceEventWorkerFixtures,
    VarianceWireFixtures,
    VarianceVantageWorkerFixtures,
    VarianceRendererWorkerFixtures {
  /**
   * Record what each spec executed, for the next run's `--since`.
   *
   * Off by default, and useless unless the application this suite drives was
   * built with `testSelectionProbes()` from `@variance-authority/sense/journal`
   * — without a collector in the page there is nothing to drain, and the worker
   * says so on stderr rather than writing an index that would exclude specs it
   * never watched.
   */
  readonly varianceExecution: boolean | ExecutionRecording;
  /** The worker's accumulation. Written once, at worker teardown. */
  readonly varianceRecorder: ExecutionRecorder | undefined;
  readonly varianceBundle: string;
  readonly varianceStore: RasterStore;
  readonly varianceBaselines: string;
  /**
   * Where each baseline goes under `varianceBaselines`, as `baselines.path`
   * spells it: `{title}/{name}-{engine}` when unset, and
   * `{dir}/__baselines__/{file}/{name}-{engine}` beside each spec.
   */
  readonly varianceBaselinePath: string | undefined;
}

export interface VarianceRuntime {
  readonly page: Page;
  readonly run: VarianceRun;
  readonly renderer?: Renderer;
  readonly store: RasterStore;
  readonly materialization?: MaterializationOptions;
  /**
   * Where the components this page rendered are declared, asked of the engine.
   * Laid over `options.source` for the artifact; absent when nobody opened one.
   */
  readonly declared?: DeclarationReader;
  /**
   * Directory to write the compared images into, for a subject a person will
   * stop on. Absent means write nothing, which is what a suite that never looks
   * at pixels should pay.
   */
  readonly evidence?: string;
  /**
   * The case this observation is made in, read the moment its document is
   * captured: a precondition said while the observation is still comparing is
   * not one the document was taken under. Absent outside a runner's case.
   */
  readonly arranged?: () => SnapshotCase;
  /** The driver tricks set on this page before it loaded, by id. Absent is none. */
  readonly driven?: readonly string[];
}

/**
 * Every fixture this package has, as a value rather than as a `test`.
 *
 * A suite extends its own base with it — `base.extend(varianceFixtures)` — which
 * is the only shape that composes with the extension module a project already
 * owns. The worker fixtures below are options: a suite names one in `use` when
 * it supplies its own renderers, store, agent bundle or listening arrangement.
 */
export const varianceFixtures: Fixtures<
  VarianceFixtures,
  VarianceWorkerFixtures,
  PlaywrightTestArgs & PlaywrightTestOptions,
  PlaywrightWorkerArgs
> = {
  ...varianceWireFixtures,
  ...varianceVantageFixtures,
  ...varianceEventFixtures,
  ...varianceCompletedFixtures,
  ...varianceDocumentFixtures,
  ...varianceDriveFixtures,
  ...varianceRendererFixtures,

  varianceBaselines: ['.variance/baselines', { scope: 'worker', option: true }],

  varianceBaselinePath: [undefined, { scope: 'worker', option: true }],

  varianceExecution: [false, { scope: 'worker', option: true }],

  // FIXME: a `variancePrecondition` call while the worker's first file is
  // collected finds no listener and records nothing rather than throwing —
  // needs the listener installed before this fixture, which Playwright sets up
  // once the file has collected.
  // One per worker: a write per assertion would contend for the index's lock.
  // Automatic, so a hook's worker fixture is torn down before it.
  varianceRecorder: [
    async ({ playwright, varianceEvents, varianceExecution, varianceWire }, use, workerInfo) => {
      if (varianceExecution === false) {
        recordsNothing();
        startWorker(undefined, playwright, undefined);
        await use(undefined);
        return;
      }
      const recorder: ExecutionRecorder = createExecutionRecorder(
        varianceExecution === true ? {} : varianceExecution,
        workerLanding(workerInfo.project, workerInfo.config.projects),
        varianceWire,
        playwrightStanding((testInfo) => recorder.owner(testInfo)),
        startedBySpec,
      );
      const stop = startWorker(recorder, playwright, journeyOrigin(varianceEvents, workerInfo));
      await use(recorder);
      await stop();
      await recorder.close();
    },
    { scope: 'worker', auto: true },
  ],

  varianceBundle: [
    // Playwright reads this parameter's destructured names to discover a
    // fixture's dependencies, and rejects a parameter it cannot destructure. An
    // empty pattern is how "depends on nothing" is spelled.
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      await use(await bundlePageAgent());
    },
    { scope: 'worker' },
  ],

  varianceStore: [
    async ({ varianceBaselines, varianceBaselinePath }, use, workerInfo) => {
      const projects = workerInfo.config.projects.map((project) => project.name);
      const { store, sweep } = checkoutStore(varianceBaselines, varianceBaselinePath, projects);
      await use(store);
      await sweep();
    },
    { scope: 'worker' },
  ],

  variance: async (
    // `varianceJourney` is depended on rather than used: where only events are
    // heard it is what puts the cookie on the context, and it has to be there before the subject
    // navigates — a head cannot be told which execution a request belongs to by
    // an id that arrived after the request did.
    //
    // Nothing is drained here. The page belongs to the test's context, and the
    // context drains every document it held once the test is done with it —
    // for every spec, including the ones that never destructure this fixture.
    {
      page,
      varianceBundle,
      varianceRecorder,
      varianceRenderer,
      varianceStore,
      varianceJourney,
      varianceVantage,
      varianceDriven,
    },
    use,
    testInfo,
  ) => {
    void varianceJourney;
    await page.addInitScript(varianceBundle);
    const declared = createDeclarationReader(page, { global: AGENT });
    const observing = async (locator: Locator, options?: VarianceOptions) => {
      // The runner already owns a per-test output directory it cleans and
      // reports from, so on this path evidence is on by default and lands where
      // a Playwright user looks for artifacts. The direct helper has no such
      // directory and therefore no such default.
      const observed = await observeLocator(
        {
          page,
          run: runOf(testInfo),
          renderer: varianceRenderer,
          store: varianceStore,
          declared,
          evidence: testInfo.outputPath('variance'),
          arranged: () => snapshotCaseOf(testInfo, varianceRecorder),
          driven: varianceDriven,
        },
        locator,
        options,
      );
      for (const [name, path] of Object.entries(observed.evidence ?? {})) {
        // The before is kept as the store keeps it, a WebP or an older PNG;
        // the after and the diff are PNGs.
        const contentType = path.endsWith('.webp') ? 'image/webp' : 'image/png';
        await testInfo.attach(`${observed.subject} ${name}`, { path, contentType });
      }
      // Annotated as well as carried, so the report shows it under a passing
      // test too.
      const taken = observed.case;
      if (taken?.preconditions !== undefined) {
        testInfo.annotations.push({ type: 'variance', description: `${observed.subject}: ${arrangedText(taken)}` });
      }
      return observed;
    };

    await use(
      Object.assign(
        observing,
        varianceDesk(varianceVantage, testInfo.testId, {
          reprieve: () => runnerReprieve(testInfo),
        }),
      ),
    );
    await declared.close();
  },
};

async function sourceOf(
  runtime: VarianceRuntime,
  given: SourceIndex | undefined,
): Promise<SourceIndex | undefined> {
  const engine = await runtime.declared?.read();
  if (engine === undefined || Object.keys(engine).length === 0) return given;
  return overlaySourceIndex(given ?? {}, engine);
}

export async function observeLocator(
  runtime: VarianceRuntime,
  locator: Locator,
  options: VarianceOptions = {},
): Promise<Observed> {
  const { page, run } = runtime;
  const subject: SubjectRef = {
    id: options.subjectId ?? subjectFromRun(run),
    kind: options.subjectKind ?? 'route',
  };

  // Read before the request is built: in-place capture photographs this very
  // document, so its acquisition is the only one whose sheet has to hold a caret
  // still. See `AcquireRequest.tier`.
  const materialization = runtime.materialization ?? { kind: 'deferred' };

  const request: AcquireRequest = {
    subject,
    ...(materialization.kind === 'in-place' ? { tier: 'raster' as const } : {}),
    viewport: viewportOf(page.viewportSize(), run),
    engine: engineOf(page),
    ...(await regionOf(page)),
    ...(options.fonts !== undefined ? { fonts: options.fonts } : {}),
    ...(options.loading === true
      ? { suspense: { timeoutMs: 0 } }
      : options.suspenseTimeoutMs !== undefined
        ? { suspense: { timeoutMs: options.suspenseTimeoutMs } }
        : {}),
    // Sent only when the test said something. The page agent holds the defaults,
    // so a bundle and a driver built from different checkouts cannot disagree
    // about what absent meant.
    ...(options.wiring !== undefined ? { wiring: options.wiring } : {}),
    ...(options.holdings !== undefined ? { holdings: options.holdings } : {}),
    ...(options.stabilize !== undefined ? { stabilize: options.stabilize } : {}),
    ...(runtime.driven !== undefined && runtime.driven.length > 0 ? { driven: runtime.driven } : {}),
  };

  // Read at capture rather than when the case ends, the accessibility tree is
  // read or the comparison returns: a later call is not what this document was
  // taken under.
  let taken: SnapshotCase | undefined;
  const acquired = await acquireFrom(page, locator, request, () => {
    taken = runtime.arranged?.();
  });
  const observed = await observeAcquired(runtime, locator, options, { subject, request, acquired });
  // The test goes on using this page, and types into the field it focused.
  await refocusAfter(page);
  return taken === undefined ? observed : { ...observed, case: taken };
}

/** The rest of an observation, from a document already captured. */
async function observeAcquired(
  runtime: VarianceRuntime,
  locator: Locator,
  options: VarianceOptions,
  captured: {
    readonly subject: SubjectRef;
    readonly request: AcquireRequest;
    readonly acquired: Awaited<ReturnType<typeof acquireFrom>>;
  },
): Promise<Observed> {
  const { page, run, renderer, store } = runtime;
  const { subject, request, acquired } = captured;
  const materialization = runtime.materialization ?? { kind: 'deferred' };
  const { document, capture, suspense, accessibility } = acquired;

  // The engine's answer laid over the caller's index, read after the acquisition
  // that registered this subject's components. Absent altogether when neither
  // has anything to say, so an artifact without a source index stays one.
  const source = await sourceOf(runtime, options.source);
  const unsettled = suspenseRefusal(suspense, {
    subjectId: subject.id,
    declaredLoading: options.loading === true,
  });
  if (unsettled !== undefined) throw new Error(unsettled);
  const snapshot: SemanticSnapshot = normalize(capture);
  // FIXME: two Playwright projects that differ only in viewport or colour scheme
  // share this key, so the second is compared against the first project's
  // image and reports `changed`, with "the subject resized". A render identity
  // folds in the scale and nothing else about the viewport, and nothing here
  // sets `label`, the one part of the key the store files apart, so no layer
  // partitions on what the `start-*.md` pages say an image is stored under.
  const key: BaselineKey = baselineKeyOf(run, subject.id, { named: options.subjectId !== undefined });

  if (materialization.kind === 'in-place') {
    const { held, snapshot: heldSnapshot, raster: candidate } = await settledCapture(
      { page, locator, request, materialization },
      { acquired, snapshot },
      { subjectId: subject.id, fonts: options.fonts ?? [], loading: options.loading === true },
    );
    const artifact: CaptureArtifact = {
      artifactVersion: 1,
      subject,
      material: { kind: 'raster', raster: candidate },
      snapshot: heldSnapshot,
      accessibility: held.accessibility,
      ...(source === undefined ? {} : { source }),
      stabilization: held.stabilization.ids,
    };
    const observation = await observeCaptureAgainstBaseline(artifact, key, {
      store,
      ...(options.sensitivity === undefined ? {} : { sensitivity: options.sensitivity }),
    });
    if (adopts(observation, run)) {
      await store.put(
        key,
        await keptRaster({
          ...candidate,
          components: hashComponents(heldSnapshot),
          snapshot: packSnapshot(heldSnapshot),
          accessibility: held.accessibility,
        }),
      );
      return accepted(observation);
    }
    return await withEvidence(runtime, key, observation, async () => candidate);
  }

  const blackBox = blackBoxRefusal(document);
  if (blackBox !== undefined) throw new Error(blackBox);
  if (renderer === undefined) throw new Error('deferred capture needs a renderer');
  const identity = renderer.identityFor(document);
  const described = await store.describe(key, identity);
  const settlement = settle(
    documentDigest(document),
    described,
    identity,
    accessibility,
    snapshot,
  );

  if (settlement.kind === 'settled') {
    return {
      subject: subject.id,
      verdict: settlement.verdict,
      because: settlement.because,
      regions: [],
      rendered: false,
      missingFonts: settlement.missingFonts ?? [],
      ...(settlement.verdict === 'unchanged' && described?.accessibility !== undefined
        ? {
            signals: {
              document: 'unchanged' as const,
              pixels: 'unchanged' as const,
              accessibility: {
                verdict: 'unchanged' as const,
                before: described.accessibility,
                after: accessibility,
              },
            },
          }
        : {}),
    };
  }

  const observation = await observeAgainstBaseline(document, key, {
    renderer,
    store,
    snapshot,
    accessibility,
    ...(source !== undefined ? { source } : {}),
    ...(options.sensitivity === undefined ? {} : { sensitivity: options.sensitivity }),
  });

  if (adopts(observation, run)) {
    await promote(store, renderer, document, key, snapshot, accessibility);
    return accepted(observation);
  }

  return await withEvidence(runtime, key, observation, () =>
    store.renderCache.get(documentDigest(document), identity),
  );
}
