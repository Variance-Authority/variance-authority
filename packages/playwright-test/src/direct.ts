import type { Locator, Page, TestInfo } from '@playwright/test';
import { attemptJourney } from './attempt-journey.js';
import type { Observed } from './evidence.js';
import { createDeclarationReader } from '@variance-authority/playwright';
import { createPlaywrightRenderer } from '@variance-authority/playwright/renderer';
import type { RasterStore, Renderer } from '@variance-authority/raster';
import { bundlePageAgent } from './bundle.js';
import { observeLocator } from './fixture.js';
import { paintingOf } from './renderers.js';
import { checkoutStore } from './render-cache.js';
import type { MaterializationOptions, VarianceOptions } from './options.js';
import { createExecutionRecorder } from './execution.js';
import type { Landing } from './execution-recorder.js';
import type { ExecutionRecording } from './execution-recording.js';
import { AGENT } from './page-agent.js';
import { enterDescribes } from './preconditions.js';
import { asRun, type VarianceRun } from './run.js';
import { unreported } from './worker-landing.js';

export interface CreateVarianceOptions {
  /** Defaults to `.variance/baselines`. */
  readonly baselines?: string;
  /**
   * Where each baseline goes under `baselines`, as `baselines.path` in the
   * config spells it. Defaults to `{title}/{name}-{engine}`.
   */
  readonly baselinePath?: string;
  /** Supply an existing renderer when the suite already owns its lifetime. */
  readonly renderer?: Renderer;
  /** Supply an existing store when baselines do not live in a directory. */
  readonly store?: RasterStore;
  /** Override only when the suite deliberately builds its own page agent. */
  readonly bundle?: string;
  /** Defaults to deferred document rendering. */
  readonly materialization?: MaterializationOptions;
  /**
   * Record what this session's page executed, for the next run's `--since`.
   *
   * Off by default. The application must be built with `testSelectionProbes()`
   * from `@variance-authority/sense/journal`; without a collector in the page
   * the session says so on stderr and records nothing.
   */
  readonly tests?: boolean | ExecutionRecording;
  /**
   * Directory to write the compared images into, for every subject a person
   * would stop on -- `changed` and `ignored`.
   *
   * Off by default, and off is a real choice: the images are the largest thing a
   * run can produce, and a suite that reads the verdict in CI and never opens a
   * picture should not pay for one. On, the observation says where they went.
   */
  readonly evidence?: string;
}

export interface DirectObservationOptions extends VarianceOptions {
  /** Defaults to `.variance/baselines`. */
  readonly baselines?: string;
  /**
   * Where each baseline goes under `baselines`, as `baselines.path` in the
   * config spells it. Defaults to `{title}/{name}-{engine}`.
   */
  readonly baselinePath?: string;
  /** Defaults to deferred document rendering. */
  readonly materialization?: MaterializationOptions;
  /**
   * Record what this observation executed. Off by default.
   *
   * One-shot: the session it opens closes immediately, so each call merges the
   * index once. A test with several observations should hold a
   * {@link createVariance} session instead and pay that once.
   */
  readonly tests?: boolean | ExecutionRecording;
  /**
   * Directory to write the compared images into, for every subject a person
   * would stop on -- `changed` and `ignored`.
   *
   * Off by default, and off is a real choice: the images are the largest thing a
   * run can produce, and a suite that reads the verdict in CI and never opens a
   * picture should not pay for one. On, the observation says where they went.
   */
  readonly evidence?: string;
}

export interface VarianceSession {
  readonly observe: (locator: Locator, options?: VarianceOptions) => Promise<Observed>;
  readonly close: () => Promise<void>;
}

/**
 * Add Variance to the Page and TestInfo the suite already owns.
 *
 * This is deliberately a helper rather than an exported `test`: an extension
 * must not make every existing fixture and matcher route through this package.
 * Callers with several observations may keep the returned renderer alive for
 * the test and close it once; the one-shot {@link observe} does that lifecycle
 * automatically.
 */
export async function createVariance(
  page: Page,
  within: TestInfo | VarianceRun,
  options: CreateVarianceOptions = {},
): Promise<VarianceSession> {
  const run = asRun(within);
  const info = 'project' in within ? within as TestInfo : undefined;
  // Each session lands on its own, and another of the same test may follow it, so
  // no session lands its spec whole. Only the reporter sees them all.
  const landing: Landing = (seen) => {
    if (info !== undefined) unreported();
    return { subjects: seen.subjects.map((subject) => ({ ...subject, complete: false })) };
  };
  const recorder =
    options.tests === undefined || options.tests === false
      ? undefined
      : createExecutionRecorder(options.tests === true ? {} : options.tests, landing);
  // The record names a spec from the repository's root. A description names its own.
  const owner = recorder === undefined ? undefined : info === undefined ? run.owner : recorder.owner(info);
  // An additive helper is commonly called after the suite has navigated, so a
  // head sees this execution from here on rather than from the first request.
  // Callers who want the whole journey call `createVariance` before navigating.
  const attempt =
    recorder === undefined || owner === undefined
      ? undefined
      : attemptJourney(() => recorder.join(owner, run.baseURL), (why) => recorder.doubt(owner, why));
  if (recorder !== undefined && owner !== undefined) {
    if (info !== undefined) await enterDescribes(info).then((tests) => recorder.declares(info, tests), uncounted);
    else uncounted(new Error("it was not given Playwright's `testInfo`, the only place that says how many tests the spec declares"));
  }
  const bundle = options.bundle ?? (await bundlePageAgent());
  const materialization = options.materialization ?? { kind: 'deferred' };
  const owned = options.store === undefined
    ? checkoutStore(
        options.baselines ?? '.variance/baselines',
        options.baselinePath,
        projectsOf(within),
      )
    : undefined;
  const store = options.store ?? owned!.store;
  const ownsRenderer = materialization.kind === 'deferred' && options.renderer === undefined;
  let closed = false;

  // Future navigations receive the agent before application code. The current
  // document receives it as well, because an additive helper is commonly called
  // after the suite has already navigated to the state it wants to inspect.
  await page.addInitScript(bundle);
  const installed = await page.evaluate(
    (global: string) =>
      typeof (globalThis as unknown as Record<string, unknown>)[global] === 'object',
    AGENT,
  );
  if (!installed) await page.evaluate(bundle);

  // Open an owned renderer only after page setup can no longer fail. Before
  // this point no session exists whose `close` the caller could reach. It
  // paints in the engine, timezone and locale this page runs in. The page is the
  // caller's, opened before this call, so its region is theirs too; nothing
  // here can pin it, and a context that set no `timezoneId` runs in the host's.
  const renderer =
    materialization.kind === 'deferred'
      ? options.renderer ?? (await createPlaywrightRenderer(await paintingOf(page)))
      : options.renderer;

  const declared = createDeclarationReader(page, { global: AGENT });
  // Last, as nothing after it can fail: the caller has no `close` to take it off with.
  await attempt?.carry(page.context());

  return {
    observe: async (locator, varianceOptions) => {
      if (closed) throw new Error('the variance session is closed');
      try {
        return await observeLocator(
          {
            page,
            run,
            store,
            materialization,
            declared,
            ...(options.evidence === undefined ? {} : { evidence: options.evidence }),
            ...(renderer === undefined ? {} : { renderer }),
          },
          locator,
          varianceOptions,
        );
      } catch (error) {
        // A refused observation is an incomplete one, and this is where the
        // helper learns that: unlike the fixture, nothing here will later read
        // the runner's verdict for this test.
        if (owner !== undefined) recorder!.mark(owner, false);
        throw error;
      } finally {
        if (owner !== undefined) await recorder!.note(page, owner);
      }
    },
    close: async () => {
      if (closed) return;
      closed = true;
      await declared.close().finally(() => attempt?.end());
      await recorder?.close();
      if (ownsRenderer) await renderer!.close();
      await owned?.sweep();
    },
  };
}

let toldUncounted = false;

/** Say once why this process's specs cannot be counted. */
function uncounted(error: unknown): void {
  if (toldUncounted) return;
  toldUncounted = true;
  process.stderr.write(
    `variance-authority: a spec that calls createVariance() runs every time — ${error instanceof Error ? error.message : String(error)}\n`,
  );
}

/**
 * The config's project names, when the runner built the `TestInfo`: a run
 * descriptor carries none, and nor does a `TestInfo` assembled by hand outside
 * the runner, which is a shape this entry point accepts.
 */
function projectsOf(within: TestInfo | VarianceRun): readonly string[] | undefined {
  if (!('project' in within)) return undefined;
  const projects = within.config.projects as readonly { readonly name: string }[] | undefined;
  return projects?.map((project) => project.name);
}

/** Observe one locator without extending or replacing Playwright's test API. */
export async function observe(
  page: Page,
  locator: Locator,
  within: TestInfo | VarianceRun,
  options: DirectObservationOptions = {},
): Promise<Observed> {
  const session = await createVariance(page, within, {
    ...(options.baselines === undefined ? {} : { baselines: options.baselines }),
    ...(options.baselinePath === undefined ? {} : { baselinePath: options.baselinePath }),
    ...(options.materialization === undefined
      ? {}
      : { materialization: options.materialization }),
    ...(options.tests === undefined ? {} : { tests: options.tests }),
    ...(options.evidence === undefined ? {} : { evidence: options.evidence }),
  });
  try {
    return await session.observe(locator, options);
  } finally {
    await session.close();
  }
}
