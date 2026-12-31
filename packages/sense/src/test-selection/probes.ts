/**
 * The build half of the journal: probes in.
 *
 * Everything here runs in whichever process bundles product source, and none
 * of it ever meets the run it is preparing for. Nothing has to: the probes
 * report the file and the text they were placed on, and the join next door
 * cuts that text again to learn what each ordinal means.
 */
import { instrumentationId, type InstrumentMode, type ModuleId } from '../instrument/index.js';
import { probesRegions } from '../instrument/identity.js';
import { readFileSync } from 'node:fs';
import { captureAfter, type ComposedMap } from './capture-after.js';
import { heldOriginal, moduleId, placeModule } from './captured-modules.js';
import { cleanId, defaultInclude, fileOrNone, mayTake, type ProbePlacement } from './instrumented-modules.js';
import { repositoryRoot } from './repository-root.js';
import { servedText } from './served-text.js';
import { builtMap, handedTexts, namesItsMap } from './source-lines.js';
import { type UnmappedNotes, refuseTransformsAfter, unmappedSteps, watchUnmapped } from './unmapped-transforms.js';
import probeLists from '../instrument/probe-lists.cjs';
import probeLog from '../instrument/probe-log.cjs';
import probeSet from '../instrument/probe-set.cjs';
import preconditions from './case-preconditions.cjs';
import { storiesAsked } from '../story/asked.js';
import { PAGE_STORY, type PageStory } from '../story/page-story.js';
import { CARRIED_SOURCE } from './carried.js';
import { COLLECTOR_IMPORT, servedCollectorImport, VIRTUAL_COLLECTOR } from './collector-import.js';
import { EXECUTION_GLOBAL } from './execution-global.js';
import { VISITED_SOURCE, type PageVisit } from './visited.js';

/** What one module reported: the ordinals it entered, deduplicated. */
export interface ExecutedModule {
  /** What the module called itself: its path and the digest of its text, `path@digest`. */
  readonly id: ModuleId;
  readonly hits: readonly number[];
  /**
   * The ordinals among `hits` entered while a module was evaluating: the root,
   * and whatever the top level called. A module evaluates once per realm, in
   * whichever subject's window it was first needed, so these are every
   * subject's and the join gives them to every subject the run drained.
   */
  readonly shared: readonly number[];
  /**
   * The ordinals among `shared` entered again once no module was evaluating:
   * a function the top level called and the subject called afterwards. The
   * subject earned these as it would had the module evaluated before its
   * window opened. Absent where nothing was entered both ways.
   */
  readonly again?: readonly number[];
}

/**
 * One `varianceBreadcrumb` call a page made: `read` with the `dimension:key`,
 * or `misused` with the argument that was wrong, the JSON text of the value —
 * `null` where JSON cannot hold it — the call site as the page spelled it, and
 * the case body's level.
 */
export type PageRead = readonly [facet: 'read' | 'misused', item: readonly [name: string, value: string | null, site: string, level: number]];

/** Everything a page entered between two drains. */
export interface ExecutionJournal {
  readonly instrumentation: string;
  readonly modules: readonly ExecutedModule[];
  /** The paths the page was on since the drain before, in order; absent in a frame, and where no document had one. */
  readonly visits?: readonly PageVisit[];
  /**
   * What the page's code read between two drains, each key and value once per
   * document, at its first site, after what the documents it replaced read;
   * absent where no collector listened, because each realm had its own recorder.
   */
  readonly read?: readonly PageRead[];
  /** The tape since the drain before, on a page `storyPageSource` made tape. */
  readonly story?: PageStory;
  /**
   * How many documents this frame held before this one whose journals this
   * drain carries, the first drain after a navigation; absent where none.
   */
  readonly replaced?: number;
}

/** What the collector exposes on {@link EXECUTION_GLOBAL}. */
export interface ExecutionCollector {
  readonly version: 1;
  readonly instrumentation: string;
  /**
   * Everything entered since the previous drain. Empties the log. `opens`, from
   * a runner whose test lines run outside the page, says whether the page's tape
   * hears what the page changes next as a test line's.
   */
  readonly drain: (opens?: boolean) => ExecutionJournal;
  /** Forget everything entered so far without reporting it. */
  readonly reset: () => void;
  /**
   * The tape since the drain before, leaving what the page entered for the next
   * drain: a runner that tapes each case takes this between cases and drains
   * the file once. Absent on a page that does not tape.
   */
  readonly story?: () => PageStory;
}

export interface TestSelectionProbeOptions {
  /**
   * A directory inside the repository; defaults to the current directory.
   * Names are relative to the checkout it sits in, never to it.
   */
  readonly root?: string;
  /** Decide which transformed modules are product source. */
  readonly include?: (file: string) => boolean;
  /** The journey head this build installs, with `journeys`. Defaults to `build`. */
  readonly label?: string;
  /**
   * `presence` probes every arrival region; `entries` probes modules and
   * functions only, and costs a fraction of it.
   *
   * It is the same choice the Vitest and Jest seams offer, and it has to be
   * the same *answer* in a repository whose seams share a coverage file: a
   * snapshot names the recipe its ordinals were cut by, and a merge discards
   * a layer cut by another one. Two seams recording one index under two modes
   * would each wipe the other every run.
   */
  readonly mode?: InstrumentMode;
  /**
   * Where the probes go. `after-transforms`, the default, runs at
   * `enforce: 'post'` and places them through the composed map;
   * `before-transforms` runs at `enforce: 'pre'` and places them in the file
   * as read, one parse and no map, for a build whose transforms only strip
   * types or JSX: a compiler that reads syntax then reads the probes.
   */
  readonly placement?: ProbePlacement;
  /**
   * Install the journey head before anything this build instrumented runs.
   *
   * For a service bundle, such as a Worker, whose modules are all evaluated
   * before any of its own code could call `collectJourneys()` first. The
   * collector imports `@variance-authority/sense/journey` and installs the
   * head under this build's `label`, told where to write by
   * `VARIANCE_AUTHORITY_PARTS`; the service's own `collectJourneys()` returns
   * that head to wrap its requests.
   */
  readonly journeys?: boolean;
}

/** The part of a Vite config that says who loads its modules. */
interface LoadedBy {
  readonly command: string;
  /** The path a dev server serves the app under. */
  readonly base: string;
  readonly consumer?: string;
  readonly isBundled?: boolean;
}

/** The part of a Vite transform's context this reads. */
export interface InstrumentingContext {
  readonly getCombinedSourcemap?: () => ComposedMap;
  /** The text the module was loaded with, before any transform. Vite's own dev server sets it, outside its types; a bundler's context, as under `bundledDev`, has none. */
  readonly originalCode?: string;
  /** Whose modules these are, from Vite 6 on: a dev server's or a build's, for a browser or a server, and whether they are bundled before it loads them. */
  readonly environment?: { readonly name?: string; readonly config?: LoadedBy };
}

/** The map a transform returns: Vite's `SourceMapInput`, one source. */
export interface InstrumentedMap {
  readonly version: 3;
  readonly sources: readonly string[];
  readonly names: readonly string[];
  readonly mappings: string;
}

/** The subset of Vite's plugin surface this uses, so nothing here needs Vite. */
export interface InstrumentingPlugin {
  readonly name: string;
  readonly enforce: 'pre' | 'post';
  /** The options it was made with, for a plugin that has to keep it rather than add a second. */
  readonly api: { readonly options: TestSelectionProbeOptions };
  /** Watch every other plugin for a rewrite with no map: {@link watchUnmapped}. */
  readonly configResolved: (config: {
    readonly command: string;
    readonly base: string;
    readonly plugins: readonly { readonly name: string; transform?: unknown; load?: unknown }[];
  }) => void;
  /**
   * Turn a build's source maps on where it writes none, after every other
   * plugin's `config`: Vite's own `vite:define` hands its map on only where
   * the build writes maps.
   */
  readonly config: {
    readonly order: 'post';
    readonly handler: (
      config: { readonly build?: { readonly sourcemap?: unknown } },
      env: { readonly command: string },
    ) => { build: { sourcemap: 'hidden' } } | undefined;
  };
  /** Forget what an earlier build in watch mode noted. */
  readonly buildStart: () => void;
  /** Take back the `.map` files a build wrote only because {@link config} turned its maps on. */
  readonly generateBundle: (options: unknown, bundle: Record<string, unknown>) => void;
  readonly resolveId: (id: string) => string | null;
  /** Answers the collector in a promise when the build was asked for stories, which loads what tells them only then. */
  readonly load: (id: string) => string | Promise<string> | { code: string; map: object | null } | null;
  /**
   * Ordered `post` after the transforms, so a plain `transform` at
   * `enforce: 'post'` runs ahead of it wherever it is listed; ordered `pre`
   * ahead of them.
   */
  readonly transform: {
    readonly order: 'pre' | 'post';
    readonly handler: (
      this: unknown,
      code: string,
      id: string,
    ) => { code: string; map: InstrumentedMap | null } | null;
  };
}

const RESOLVED_COLLECTOR = `\0${VIRTUAL_COLLECTOR}`;

/**
 * The Vite plugin whose `transform` hook instruments each module of a build.
 *
 * ```js
 * // vite.config.ts
 * import { testSelectionProbes } from '@variance-authority/sense/journal';
 *
 * export default {
 *   plugins: [testSelectionProbes()],
 * };
 * ```
 *
 * A Storybook takes it through `@variance-authority/storybook-collector` in
 * its `addons`, which adds it under Vite.
 *
 * `enforce: 'post'`, so no transform of the project's reads a probe: a
 * compiler that reads syntax — a CSS-in-JS extractor, a memoising compiler —
 * would refuse probed code, or compile it into something the project does not
 * ship. The regions are still the file's as it is on disk,
 * the text the join cuts again and a diff is written against; the composed
 * map says where each one's code went, and a region it carries nowhere fires
 * when the module loads. A `vite build` that writes no map has its maps turned
 * on for the transforms, `hidden`, and every `.map` file taken back out of the
 * bundle, so what it writes is what it wrote before. A plugin that rewrote the file and returned no map
 * stops the build, and the dev server, by name. `placement:
 * 'before-transforms'` runs it at `enforce: 'pre'` instead, on the file as
 * read, and none of that applies.
 */
export function testSelectionProbes(
  options: TestSelectionProbeOptions = {},
): InstrumentingPlugin {
  const root = repositoryRoot(options.root ?? process.cwd());
  const include = options.include ?? defaultInclude;
  const before = options.placement === 'before-transforms';
  // Read as the plugin is made, as the rule reads it: what the collector is served never changes under one build.
  const stories = storiesAsked();
  // Imports evaluate first, so a head owns `__VA__` before the collector's
  // page engine looks, and the page engine defers to it.
  const served = (collector: string): string => options.journeys !== true
    ? collector
    : `import { collectJourneys } from "@variance-authority/sense/journey";\ncollectJourneys(${JSON.stringify({ head: options.label ?? 'build' })});\n${collector}`;

  const name = 'variance-authority:test-selection-probes';
  let serving = false;
  /** The config resolved last, read where a module's own context names no environment, as on Vite 5. */
  let resolved: LoadedBy | undefined;
  /**
   * What a dev server's `load` made of each text a module's transforms begin
   * with, by the module and that text: `probed` already, or the file as `read`,
   * which its transform need not read again. None is taken out, because
   * transforms of one module overlap, two environments' or two versions'.
   */
  const loads = new Map<ModuleId, 'probed' | 'read'>();
  /** What `load` handed on probed, by environment and module, until its transform takes it: the answer where a context does not carry the loaded text. */
  const handed = new Set<string>();
  const inEnvironment = (context: InstrumentingContext | undefined, id: string): string => `${context?.environment?.name}\0${id}`;
  /** What the plugins this build watches noted by module, its own and no other build's. */
  let notes: UnmappedNotes | undefined;
  /** Whether this build writes maps only because the probes turned them on. */
  let mapsOurs = false;
  return {
    name,
    enforce: before ? 'pre' : 'post',
    api: { options },
    // `hidden`, so no bundle names a map, and every `.map` it writes is taken back below.
    config: { order: 'post', handler: (config, env) => {
      mapsOurs = !before && env.command === 'build' && !config.build?.sourcemap;
      return mapsOurs ? { build: { sourcemap: 'hidden' } } : undefined;
    } },
    // A build hands each plugin its own context, so a step is noted by module there.
    configResolved: (config) => {
      serving = config.command === 'serve';
      resolved = config;
      // Ahead of every transform, no map is read, so no step is watched for one.
      if (before) return;
      notes = watchUnmapped(config.plugins, name, serving ? 'context' : 'module');
      refuseTransformsAfter(config.plugins, name);
    },
    // A build in watch mode starts again: what an earlier one noted is stale.
    buildStart: () => notes?.clear(),
    generateBundle: (_options, bundle) => {
      if (!mapsOurs) return;
      // The maps of what the build wrote, each named after its file; a `.map` another plugin emits stays.
      for (const file of Object.keys(bundle)) if (!file.endsWith('.map')) delete bundle[`${file}.map`];
    },
    resolveId: (id) => (id === VIRTUAL_COLLECTOR || id === RESOLVED_COLLECTOR ? RESOLVED_COLLECTOR : null),
    load(this: InstrumentingContext | undefined, id) {
      // A build reads the file below Node, so a text `variance janus` serves reaches it only here; a dev server reads it through Node.
      if (id !== RESOLVED_COLLECTOR) return serving ? (before ? null : probedFirst(id, this)) : id === cleanId(id) ? servedText(id) ?? null : null;
      const collector = executionCollectorSource(options.mode);
      if (stories) return toldCollector(collector).then(served);
      return served(collector);
    },

    transform: { order: before ? 'pre' : 'post', handler(code, specifier) {
      const source = cleanId(specifier);
      if (source === RESOLVED_COLLECTOR) return null;
      if (before) {
        // The collector import follows the last line, as below, so no line moves.
        const captured = placeModule(root, source, code, include, undefined, options.mode);
        return captured === undefined ? null : { code: `${captured.code}${COLLECTOR_IMPORT}`, map: null };
      }
      // Vite hands every transform its context; a caller that calls this by hand has none.
      const context = this as InstrumentingContext | undefined;
      // Only a bundler resolves the bare specifier: a dev server's modules are loaded one by one, by a browser under `base` or by Vite's module runner, whose URLs leave it out.
      const loadedBy = context?.environment?.config ?? resolved;
      const collector = loadedBy?.command !== 'serve' || loadedBy.isBundled === true ? COLLECTOR_IMPORT : servedCollectorImport(loadedBy.consumer === 'server' ? '/' : loadedBy.base);
      const loaded = context?.originalCode;
      const made = loaded === undefined ? undefined : loads.get(moduleId(specifier, loaded));
      if (made === 'probed' || (loaded === undefined && handed.delete(inEnvironment(context, specifier)))) return { code: `${code}${collector}`, map: null };
      const combined = context?.getCombinedSourcemap;
      const map = typeof combined === 'function' ? () => combined.call(context) : undefined;
      const captured = captureAfter(root, source, code, include, options.mode, map, {
        unmapped: unmappedSteps(context, specifier, notes),
        variant: specifier !== source,
        original: heldOriginal(source, made === 'read' ? loaded : undefined),
      });
      if (captured === undefined) return null;

      // After the last line, so no position in the module moves and its
      // directive prologue stays first: `"use client"` is a directive only
      // there. An import is hoisted from wherever it is written, so the
      // collector still evaluates before this module's body, which is where its
      // first probe is. The module's other imports evaluate first, and every
      // one of them that carries a probe imports the collector itself.
      return {
        code: `${captured.code}${collector}`,
        map: captured.mappings === undefined ? null : { version: 3, sources: [source], names: [], mappings: captured.mappings },
      };
    } },
  };

  /**
   * A file that names its own map, a build's output, loaded probed by a dev
   * server. A dev server starts the composed map from that map, so it names
   * the build's sources and never the file, and no placement after the
   * transforms could join the file's regions; a build starts from the file's
   * text, and places it after them as it does every module. The probed text
   * is the one a dev server hands its plugins, with the comment blanked, and
   * the file's own map goes on with it, as the dev server would have read it.
   */
  function probedFirst(id: string, context: InstrumentingContext | undefined): { code: string; map: object | null } | null {
    // Left by a load whose transform never came, as when a step ahead of it failed.
    handed.delete(inEnvironment(context, id));
    const file = cleanId(id);
    // Under `node_modules`, `include` is asked first: no map there is read.
    if (id !== file || !mayTake(file, include)) return null;
    const disk = fileOrNone(file, (path) => readFileSync(path, 'utf8'));
    if (disk === undefined) return null;
    if (!namesItsMap(disk)) {
      loads.set(moduleId(id, disk), 'read');
      return null;
    }
    const captured = placeModule(root, file, handedTexts(disk).at(-1)!, include, undefined, options.mode, heldOriginal(file, disk));
    if (captured === undefined) return null;
    loads.set(moduleId(id, captured.code), 'probed');
    handed.add(inEnvironment(context, id));
    return { code: captured.code, map: builtMap(disk, file, (path) => readFileSync(path, 'utf8')) ?? null };
  }
}

/**
 * A reader of the page's `varianceBreadcrumb` calls, as an expression, or
 * `undefined` where the page already has a recorder, which places its reads
 * itself. A page runs for the case that drives it, so every read is at the
 * case body's level, and each `take()` closes a window: what the page read
 * since the last, each key and value once, at its first site.
 */
function pageReaderSource(): string {
  const symbol = (name: symbol): string => `Symbol.for(${JSON.stringify(Symbol.keyFor(name))})`;
  return `(() => {
  const PRECONDITION = ${symbol(preconditions.PRECONDITION)};
  const BREADCRUMB = ${symbol(preconditions.BREADCRUMB)};
  const MISPLACED = ${symbol(preconditions.MISPLACED)};
  const LOADING = Symbol('loading');
  const CASE_LEVEL = ${preconditions.CASE_LEVEL};
  ${preconditions.RECORDER_PARTS.map(String).join('\n')}
  if (globalThis[BREADCRUMB] !== undefined) return undefined;
  const said = globalThis[PRECONDITION];
  const heard = recorder(globalThis, () => 'page');
  heard.loaded();
  // A page says no precondition: its case does, in the driver.
  if (said === undefined) delete globalThis[PRECONDITION];
  else globalThis[PRECONDITION] = said;
  return {
    take() {
      const { read, misused } = heard.take('page');
      return [...read.map((item) => ['read', item]), ...misused.map((item) => ['misused', item])];
    },
  };
})()`;
}

/**
 * The collector a build asked for stories serves: `collector` behind the page's
 * tape and teller. What makes them loads only here, as the build asks for it.
 */
export function toldCollector(collector: string): Promise<string> {
  return import('../story/page-told.js').then(({ toldCollectorSource }) => toldCollectorSource(collector));
}

/**
 * The page half, as source, because it has to cross `page.evaluate` or a bundler.
 *
 * The engine is `instrument/probe-log.cts`, sent as its own source with
 * `instrument/probe-set.cts` and `instrument/probe-lists.cts`, so a page
 * records with the code a test runner records with. A page has one bucket and
 * never switches it: a drain reads it out and empties it in place.
 *
 * `globalThis.__VA__` keeps its identity for the life of the page, because
 * every module reads it once and keeps it, and the drain on
 * {@link EXECUTION_GLOBAL} is the one installed with it.
 */
export function executionCollectorSource(mode?: InstrumentMode): string {
  const instrumentation = instrumentationId(mode);
  return `
const engine = (${probeLog.createEngine.toString()})(false, ${probeSet.probeSet.toString()});
const lists = ${probeLists.lists.toString()};
const bucket = engine.open('');
engine.use(bucket);
// Under \`loads\` the mark is the only signal, and a page reused between
// subjects evaluates a module once: each drain leaves the modules the page
// holds in the bucket, so the next subject is charged with them too.
const carries = ${JSON.stringify(!probesRegions(mode))};
// A realm that already has a root has a collector that knows more than this
// one: a Node head keys its buckets by journey, and a page has nowhere to put a
// caller. Deferring is what lets one instrumented build serve a page and a
// service. The drain goes with the root: a collector that deferred holds a
// bucket nothing writes to, so a second bundle on one page offering its own
// would have the page report that it ran nothing.
if (globalThis.__VA__ === undefined) {
  // A runner, or a build, that asked for stories left a maker on the page
  // before it loaded: the tape goes in front of the root.
  const maker = globalThis[Symbol.for(${JSON.stringify(PAGE_STORY)})];
  const story = typeof maker === 'function' ? maker(engine) : undefined;
  globalThis.__VA__ = story === undefined ? engine.root : story.root;
  const realm = globalThis;
  // What the page's code reads goes out with what it entered, for the driver
  // to lay on the case it drained.
  const reader = ${pageReaderSource()};
${VISITED_SOURCE}
  const drain = (opens) => {
    // In the order the page first registered each module, drain after drain.
    const own = visits.take();
    if (carries) engine.carry();
    const before = carry.take();
    const parts = before === undefined ? own : [...(before.visits ?? [{}]).map(({ path, modules }) => ({ path, modules: modules ?? before.modules })), ...own];
    const drained = { instrumentation: ${JSON.stringify(instrumentation)}, modules: parts.length === 1 ? parts[0].modules : joined(parts.map(({ modules }) => modules)) };
    if (parts.some(({ path }) => path !== undefined)) drained.visits = parts.length === 1 ? [{ path: parts[0].path }] : parts;
    if (before !== undefined) drained.replaced = 1 + (before.replaced ?? 0);
    if (reader !== undefined || before?.read !== undefined) drained.read = [...(before?.read ?? []), ...(reader?.take() ?? [])];
    if (story !== undefined) {
      drained.story = story.take(opens);
      if (before?.story !== undefined) drained.story.before = [before.story];
    }
    return drained;
  };
${CARRIED_SOURCE}
  globalThis[${JSON.stringify(EXECUTION_GLOBAL)}] = {
    version: 1,
    instrumentation: ${JSON.stringify(instrumentation)},
    drain,
    reset() {
      visits.take();
      reader?.take();
      if (carries) engine.carry();
      carry.forget();
      story?.take();
    },
    ...(story === undefined
      ? {}
      : {
          story: () => {
            const taken = story.take();
            const before = carry.story();
            if (before !== undefined) taken.before = [before];
            return taken;
          },
        }),
  };
}
`;
}
