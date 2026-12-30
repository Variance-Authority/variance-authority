import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createCallSiteResolver, overlaySourceIndex } from '@variance-authority/core/attribute';
import { recipeToDrive, type Recipe } from '@variance-authority/core/format';
import { connectionRefused, createDeclarationReader, fetchModules } from '@variance-authority/playwright';
import { createStoryRecorder } from './execution.js';
import { harnessPage, readParameters } from '@variance-authority/storybook';
import { realize, storyIdOf } from './parameters.js';
import type { StorybookCollectorOptions } from './options.js';
import { readStory, type Reading } from './read.js';
import { openWorld, type World, type WorldRecipe } from './world.js';
export type {
  Collected,
  Collector,
  CollectorConfig,
  CollectorContext,
  Plan,
  PlannedSubject,
  Visit,
  VisitedSubject,
} from './contract.js';
import type { Collected, Collector, CollectorContext, Plan, PlannedSubject, Visit } from './contract.js';
import { operatorError } from './operator.js';

/** Said in two places, because a mismatched kind can be caught at either. */
const WRONG_KIND =
  'this collector expects `subjects.kind: "storybook"`, which is what supplies the plan';
import { serveStatic, type StaticServer } from './serve.js';
import { scanSource } from './source.js';

/**
 * The Storybook collector, shipped.
 *
 * ## Why this package exists, stated as the thing it retracts
 *
 * This repository's position was that mounting is the adopter's, once, per
 * project — and it measured the cost honestly at 341 lines rather than the
 * "about thirty" the source had guessed. That position is right about React
 * applications and wrong about Storybook, for a reason the measurement itself
 * shows: of those 341 lines, the parts that were genuinely *this project's* were
 * a map of three ready selectors, a directory to scan for components, and a
 * static server. Everything else was Storybook's own contract being re-typed.
 *
 * A story index is a documented artifact. A preview owns its own mount and
 * exposes a channel for switching stories. So for this one subject source the
 * mounting problem is already solved by somebody else, and asking every adopter
 * to re-solve it was charging them for our boundary rather than for their
 * project.
 *
 * **What stays theirs.** Readiness per story, because Storybook's `storyRendered`
 * fires when the story function returns — which for a component that defers work
 * is *before the component exists*. That is knowledge about a component, and a
 * project-wide default would be a guess about all of them.
 *
 * ## What it does not make generic
 *
 * Nothing outside Storybook. A Playwright suite, a route table or a bespoke
 * mount is still a collector somebody writes — see
 * [`@variance-authority/playwright-test`](https://variance-authority.dev/reference/packages/playwright-test) for the surface
 * where the adopter's own test body plays that part instead.
 */

const STORY_ROOTS = ['#storybook-root', '#root'];

/**
 * Two candidate paths, because this module is imported from two places.
 *
 * A consumer imports `dist/index.js` and the bundle sits beside it. This
 * repository's own tests import `src/index.ts`, where it does not — and a
 * collector that only worked when nobody in the project tested it would be a
 * collector nobody in the project tested.
 */
async function pageAgentBundle(): Promise<string> {
  const candidates = [
    new URL('./page-agent.bundle.js', import.meta.url),
    new URL('../dist/page-agent.bundle.js', import.meta.url),
  ];

  for (const path of candidates) {
    try {
      return await readFile(path, 'utf8');
    } catch {
      // Next candidate. The throw below names both, so a genuinely missing
      // bundle still fails with somewhere to look rather than a bare ENOENT.
    }
  }

  throw new Error(
    `the storybook page agent bundle is missing (looked in ` +
      `${candidates.map((path) => fileURLToPath(path)).join(' and ')}); ` +
      'it is built when the package is built: a checkout is missing its build, and an ' +
      'installed copy is missing a published file',
  );
}

/**
 * Build the module a `subjects.collector` path should default-export.
 *
 * A factory rather than a plugin: the config still names a module, the module
 * still exports a function, and the extension mechanism is unchanged. What the
 * adopter writes shrinks to the two facts only they hold.
 *
 * ```js
 * import { storybookCollector } from '@variance-authority/storybook-collector';
 *
 * export default storybookCollector({
 *   ready: { 'surface--deferred': '[data-testid="ready"]' },
 *   source: { dirs: ['src'] },
 * });
 * ```
 */
export function storybookCollector(
  options: StorybookCollectorOptions = {},
): (context: CollectorContext) => Promise<Collector> {
  return async function createCollector(context: CollectorContext): Promise<Collector> {
    const { config, plan } = context;
    const roots = options.roots ?? STORY_ROOTS;

    // Resolved here as well as in the page, because the driver applies three of
    // its tricks and has to know which. An unknown id or an instant with no zone
    // is the operator's to fix, and is said before a browser opens.
    let stabilize: Recipe;
    try {
      stabilize = recipeToDrive(options);
    } catch (error) {
      throw operatorError((error as Error).message, { cause: error });
    }

    // Checked before anything reads it. `index` is what `subjects.kind:
    // "storybook"` supplies, so a config naming another kind arrives here with
    // nothing to serve — and the guard further down in `plan()` is too late,
    // because this line runs first.
    const index = config.subjects.index;
    if (index === undefined) throw operatorError(WRONG_KIND);

    // The build the config named, not a sibling this file assumed. Serving the
    // directory that holds the planned index is the only arrangement in which the
    // stories driven and the stories planned are guaranteed to be the same ones.
    const staticDir = dirname(index);

    if (options.baseUrl === undefined && !existsSync(join(staticDir, 'index.json'))) {
      throw operatorError(
        `${staticDir} has no index.json; build the Storybook first, or point ` +
          '`baseUrl` at one that is already served',
      );
    }

    const source = options.source === undefined ? undefined : scanSource(process.cwd(), options.source);

    // What each story executed, if anybody asked. The index it feeds is the one
    // the Vitest seam writes: same probe recipe, same block ordinals, one index
    // across every origin.
    const recorder =
      options.tests === undefined || options.tests === false
        ? undefined
        : await createStoryRecorder(index, options.tests === true ? {} : options.tests);
    // Ahead of the agent, so the collector it evaluates hands its engine to the tape.
    const agent = await pageAgentBundle();
    const bundle = recorder?.storyPage === undefined ? agent : `${await recorder.storyPage()}\n${agent}`;

    let served: StaticServer | undefined;
    if (options.baseUrl === undefined) served = await serveStatic(staticDir);
    const baseUrl = options.baseUrl ?? served!.baseUrl;

    // The recipe both worlds are built from, written down once.
    //
    // `collectAlone` opens its world from this same value, which is what makes
    // "identical except for isolation" a property of the code rather than a
    // discipline two call sites keep by hand: the viewport, the fonts, the
    // bundle, the preview address and the network options cannot differ between
    // the two worlds, because there is only one of each. See `world.ts`.
    //
    // Pointed at the preview, so `collectStory` finds itself already there and
    // does not navigate: one navigation for a whole run is the saving ADR-0009
    // rests on, and it is easiest to keep by never taking a second one. The
    // isolated world opens on the same address for a second reason — the preview
    // shell is not a subject, so landing on it is not something having run first.
    const recipe: WorldRecipe = {
      harness: {
        url: `${baseUrl}/iframe.html`,
        bundle,
        viewport: config.viewport,
        ...(config.fonts !== undefined ? { fonts: config.fonts } : {}),
        ...(config.timezoneId !== undefined ? { timezoneId: config.timezoneId } : {}),
        ...(config.locale !== undefined ? { locale: config.locale } : {}),
        ...(options.headless !== undefined ? { headless: options.headless } : {}),
        stabilize,
        // Every world of the run in one context, which is where the browser
        // keeps its HTTP cache: a worker's preview boots from what the first
        // world fetched. The pages share cookies and storage with it, as stories
        // in one preview already share a document. Across workers what a story
        // finds left behind depends on scheduling: which worker read which story
        // before it decides the cookies, storage and service workers, msw's
        // among them, that it meets.
        warm: true,
      },
      // Installed in `prepare`, which runs before the first navigation: an
      // observation that starts afterwards has already missed the assets the
      // preview loaded on its way up, and a URL nobody saw is a hole in the key.
      ...(options.network === false
        ? {}
        : {
            network: {
              ...(config.blank !== undefined ? { blank: config.blank } : {}),
              ...(options.hashAssets !== undefined ? { hashAssets: options.hashAssets } : {}),
              // Watching without turning the cache off. Safe because a Storybook
              // world never resets its observation: each story carries the
              // page's whole set, so nothing the cache answers silently is lost.
              cache: true,
            },
          }),
    };

    let world: World;
    try {
      world = await openWorld(recipe);
    } catch (error) {
      await served?.close();
      // Only an address the operator gave: a refusal from the server this
      // collector started is this collector's defect.
      if (options.baseUrl !== undefined && connectionRefused(error)) {
        throw operatorError(
          `nothing is listening at ${new URL(baseUrl).origin}, or at the address it redirects to: the ` +
            `browser was refused the connection to ${recipe.harness.url}. Start Storybook, then run this again`,
          { cause: error },
        );
      }
      throw error;
    }

    // Every input to a `Collected` that is not the world, computed once and
    // handed to both readings — so the only thing that differs between a shared
    // collection and an isolated one is what else has run.
    const reading: Reading = {
      config,
      options,
      baseUrl,
      roots,
      ...(source !== undefined ? { source } : {}),
    };

    // One per run, not one per story. Every story in a Storybook is written in
    // the same handful of modules, so the second story onward resolves its call
    // sites out of this cache without a single fetch. Built over the run's own
    // page, because an isolated world is closed before anyone could ask it for a
    // frame — and it would resolve the same modules from the same server anyway.
    const callSites = createCallSiteResolver(fetchModules(world.page), { sourceRoot: process.cwd() });

    // Asked of the engine, laid over the scan. The scan answers names it found in
    // the configured directories; the engine answers the functions this page
    // rendered, and where the two name the same component the engine's file is
    // the one that ran. Read after each subject so the union grows with the run.
    //
    // The run's reader, not the only one. What the engine has met is a fact
    // about the page it met them in: a name registered by an earlier subject
    // stays in this registry for the rest of the run, so an isolated reading
    // laid over it would carry what else has run — the one thing it exists to
    // leave out. `collectAlone` reads the engine of the world it opened.
    const declared = createDeclarationReader(world.page);
    async function withDeclared(collected: Collected, reader = declared): Promise<Collected> {
      if (!collected.ok) return collected;
      const engine = await reader.read();
      if (Object.keys(engine).length === 0) return collected;
      return { ...collected, source: overlaySourceIndex(collected.source ?? {}, engine) };
    }

    /**
     * Reach one planned story on a standing world: read its parameters, then
     * read each subject they make of it.
     *
     * The parameters are read first, on the page the story is about to be shown
     * in, which imports the story's file — the import `showStory` would have
     * made, charged to this story's `collect`. A story that excludes itself is
     * not shown. Each width is the same story on the same page at another size,
     * so nothing is opened, loaded or booted for it.
     */
    async function visit(
      on: World,
      planned: PlannedSubject,
      reader: ReturnType<typeof createDeclarationReader>,
    ): Promise<Collected | Visit> {
      const read = await readParameters(harnessPage({ page: on.page }), storyIdOf(planned.subject.id));
      const realized = realize(planned, read, config.viewport);
      if ('excluded' in realized) return { ok: false, excluded: true, because: realized.excluded };
      if ('refused' in realized) return { ok: false, because: realized.refused };

      const [only] = realized.subjects;
      if (realized.subjects.length === 1 && only === planned && realized.warning === undefined) {
        return withDeclared(await readStory(on, reading, planned, recorder), reader);
      }

      const subjects: { planned: PlannedSubject; collected: Collected }[] = [];
      for (const subject of realized.subjects) {
        subjects.push({ planned: subject, collected: await withDeclared(await readStory(on, reading, subject, recorder), reader) });
      }
      return {
        subjects,
        ...(realized.warning === undefined ? {} : { warnings: [realized.warning] }),
        ...(realized.incomplete === true ? { incomplete: true as const } : {}),
      };
    }

    const collector: Collector = {
      async plan(): Promise<Plan> {
        if (plan === undefined) {
          throw operatorError(WRONG_KIND);
        }
        return plan;
      },

      async collect(planned: PlannedSubject): Promise<Collected | Visit> {
        return visit(world, planned, declared);
      },

      /**
       * The same reading, out of a world nothing else has touched.
       *
       * A fresh browser, a fresh context and a fresh page on the same preview,
       * showing this story and no other. Everything else is held identical by
       * construction: the world comes from the same {@link WorldRecipe} the run
       * was opened with, and the reading from the same {@link Reading} — same
       * viewport, same fonts, same ready selector, same ignore rules, same
       * wiring and holdings, same suspense budget, same roots, same source
       * index, and the same static server, so every asset URL and therefore the
       * environment key is the one the shared world produced.
       *
       * That last one is why the server is reused rather than restarted. A
       * second server answers on a second port, every asset URL moves, the key
       * moves with it, and every subject comes back changed with the port as its
       * cause — a clean collection that differs from the dirty one everywhere
       * settles nothing.
       *
       * The cost is a browser launch per subject, which is why `alone.limit`
       * exists and why the run only spends it on subjects it already called
       * `changed`.
       */
      async collectAlone(planned: PlannedSubject): Promise<Collected> {
        const alone = await openWorld({ ...recipe, harness: { ...recipe.harness, isolated: true } });
        // This world's engine. The run's reader has met every function every
        // earlier subject rendered, and would lay all of them over this reading.
        const declaredAlone = createDeclarationReader(alone.page);
        try {
          return await withDeclared(await readStory(alone, reading, planned), declaredAlone);
        } finally {
          // Always, including after a throw. A world left open is a browser
          // process and a port held for the rest of the run, and the run is
          // still going: this is called per changed subject, up to `alone.limit`
          // of them.
          await declaredAlone.close();
          await alone.close();
        }
      },

      /**
       * A second standing world for a worker: the same recipe, so the same
       * server, bundle and fonts, and therefore the key the run's own world
       * produces. Its engine reader is its own, because what an engine has met is
       * a fact about one page. The recorder is shared — it drains the page it is
       * handed, so a story's crossings are its own whichever world ran it — and
       * is closed once, by this collector.
       */
      async openWorker(): Promise<Collector> {
        const lane = await openWorld(recipe);
        const declaredHere = createDeclarationReader(lane.page);
        return {
          plan: async () => collector.plan(),
          collect: async (planned) => visit(lane, planned, declaredHere),
          callSites,
          async close(): Promise<void> {
            await declaredHere.close();
            await lane.close();
          },
        };
      },

      callSites,

      // The route collector closes in the same order, recorder first, so every
      // head's account is in before the world that drove it goes.
      // FIXME: one collector shell for both; until then they are kept in step by hand.
      async close(costs?: ReadonlyMap<string, number>): Promise<void> {
        await recorder?.close(costs);
        await declared.close();
        // Only the run's own world. An isolated one is opened and closed inside
        // `collectAlone`, and a worker's by the run before this is called.
        await world.close();
        await served?.close();
      },
    };
    return collector;
  };
}

export type { StorybookCollectorOptions } from './options.js';
export type { StoryExecutionOptions } from './execution.js';
export { DEFAULT_STABILIZE } from '@variance-authority/core/format';
export type { SourceScan } from './source.js';
export type { AcquireRequest, Acquired } from './page-agent.js';
