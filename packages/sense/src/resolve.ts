/**
 * A specifier, as written, into a file on this disk.
 *
 * A scan resolves every language in the native addon (`native/src/resolve.rs`,
 * `native/src/world.rs`). This is the one resolution left in JavaScript: a
 * module specifier a diff adds, asked by [`taint`](./taint/join.ts) from files
 * the scan never read. `tsconfig` paths, export conditions and extension order
 * live here, and none of them is allowed to change what counts as an import.
 *
 * ## What it refuses to answer
 *
 * Everything outside the repository. A builtin, a package in `node_modules`, a
 * path above the root — all three come back as nothing, because nothing in a diff
 * of this repository can be that file and an edge to it could never carry a
 * change.
 *
 * ## The case-folding problem
 *
 * macOS and Windows match filenames without regard to case, so a specifier can
 * resolve to a file it does not name. Two functions exist only for that,
 * `landed` here and `caseFolded` in
 * [`case-insensitive-match.ts`](./case-insensitive-match.ts), and both are
 * invisible on the case-sensitive machine most CI runs on — which is exactly why
 * they are written down rather than discovered.
 */

import { realpathSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';
import { ResolverFactory, type NapiResolveOptions, type ResolveResult } from 'oxc-resolver';
import { native } from './addon.js';
import { caseFolded, isDeclaration } from './case-insensitive-match.js';
import { customConditionsFor } from './conditions.js';
import { emittedFrom, type Emitted } from './emitted.js';
import { STYLE_EXTENSIONS } from './language.js';
import { MODULE_EXTENSIONS } from './read.js';
import { nativePaths } from './package-owner.js';

/** What a caller may say about resolution, and nothing about what to scan. */
export interface ResolveOptions {
  /**
   * A named project supplies runtime paths and export conditions. Automatic
   * runtime lookup uses files and package manifests first, then the checkout
   * root’s custom conditions and a matching `paths` entry for a package miss.
   * `false` skips the project.
   */
  readonly tsconfig?: string | false;
  /**
   * The complete export condition set. When absent, automatic lookup starts
   * with {@link DEFAULT_CONDITIONS}. A named project adds its conditions up front.
   */
  readonly conditionNames?: readonly string[];
}

/** Source before built output: a package that publishes both is worth more as source. */
export const DEFAULT_CONDITIONS = ['source', 'import', 'require', 'default'] as const;

/**
 * The resolvers a scan needs, plus the memo they share.
 *
 * When project resolution selects a declaration, runtime lookup tries the
 * executable entries of the ordinary package.
 */
export interface Resolvers {
  /** Active export conditions without the importing project's path mappings. */
  readonly runtimeFor: (from: string) => ResolverFactory;
  /** The per-file project and any explicit conditions to give the source resolver. */
  readonly options: ResolveOptions;
  /** The ordinary resolver, or the importing file’s resolver for a named project. */
  readonly modulesFor: (from: string) => ResolverFactory;
  /** No extension rewriting, for the one request where the rewrite is the bug. */
  readonly exact: ResolverFactory;
  /** Resolved path → where it landed, memoised for the scan. */
  readonly canonical: Map<string, Landing>;
  /** The root the repository paths in `canonical` were worked out against. */
  against: string | undefined;
  /** Built output → the source it is built from ([`emitted.ts`](./emitted.ts)). */
  readonly emitted: Emitted;
  /** What the file currently being resolved has already asked. */
  readonly asking: Asking;
  /**
   * The repository paths a scan recorded, once a caller names them.
   *
   * The evidence a landing under `build/` needs: without it such a landing
   * resolves to nothing (`repo_path.rs`).
   */
  listed: { has(path: string): boolean } | undefined;
}

/**
 * Where one resolved path landed: how the disk spells it, and where that sits.
 *
 * The two travel together because they are one answer about one path, and
 * because the second is the expensive one to repeat. A 200,000-file tree draws
 * **1,210,225 edges to 202,226 distinct files**, so a repository path worked out
 * at each edge is 1.2 million `relative` calls and 1.2 million strings for two
 * hundred thousand distinct values. Worked out once per landing it is two
 * hundred thousand of each. Measured on that tree: **five to six seconds off a
 * forty-second scan**, producing the same 1,210,225 edges.
 *
 * It saves time and **no memory at all**, which is worth writing down because
 * the obvious reason to expect otherwise is wrong. The live heap of a finished
 * scan is 163.3 MiB with this memo and 163.3 MiB without it, to the tenth of a
 * mebibyte, because the edge targets were already shared before anything here
 * interned them: `test-support/scan.ts` asks `built.has(edge.to)` for every
 * edge, and a string used as a map key is internalized by V8 — the duplicate
 * becomes a pointer to the one canonical copy. Interning a string the engine is
 * about to intern buys nothing.
 */
export interface Landing {
  /** The path as the filesystem spells it — symlinks followed, case as stored. */
  readonly disk: string;
  /** That path inside the repository, or nothing when it is outside. */
  readonly file: string | undefined;
}

/**
 * One file's resolutions, and which file they belong to.
 *
 * Resolution is a question about the importing *file*. A solution-style
 * `tsconfig` picks the project that governs a file by matching it against each
 * reference's `include` and `exclude`, so `src/widget.ts` and
 * `src/widget.test.ts` can answer to configs whose `paths` disagree — and
 * whichever the scan reached first would answer for the other. So the file is
 * part of what an answer is keyed by, and that is not negotiable.
 *
 * It is also the *whole* reach of the memo, which is why the memo is this shape
 * rather than one map for the run. Scanning material-ui's `packages/` asks
 * 86,304 times and 86,222 of those are distinct: the memo answers eighty-two,
 * and every one of the eighty-two is one file naming one specifier twice —
 * imported for its value and again for its type, re-exported beside the import,
 * or simply written twice. An entry for a file the scan has finished with can
 * never be read again, so a map for the run is a map of dead answers.
 *
 * Measured on a 200,000-file tree making 1,210,225 requests, all distinct: held
 * for the run those answers are **619.5 MiB** of peak resident memory (1,819.0
 * against 1,199.5) and save nothing, because a repeat across two files is not a
 * thing that exists. Held for one file they are a few entries. The key is
 * unchanged — the file is still in it, as the enclosing object rather than as a
 * prefix — so no answer is shared that was not shared before.
 *
 * `null` is a resolution that failed, remembered because failure is the
 * expensive answer: a bare specifier that is not in this repository walks the
 * whole `node_modules` chain to the root before it comes back with nothing.
 * Within one file, `react` written ten times is nine walks saved.
 */
export interface Asking {
  /** The file every answer is about. Nothing until the first question. */
  file: string | undefined;
  /** Specifier → where it landed, or `null` for nowhere. */
  readonly answers: Map<string, string | null>;
}

export function resolversFor(options: ResolveOptions): Resolvers {
  const tsconfig = options.tsconfig ?? 'auto';

  const defaults = [...(options.conditionNames ?? DEFAULT_CONDITIONS)];
  // Held whole, because `cloneWithOptions` replaces options rather than merging
  // them: a condition set is a clone built from every option below.
  const moduleOptions: NapiResolveOptions = {
    extensions: [...MODULE_EXTENSIONS, ...STYLE_EXTENSIONS, '.json'],
    conditionNames: defaults,
    mainFields: ['source', 'module', 'main'],
    // A TypeScript file under `nodenext` imports `./graph.js` and means
    // `./graph.ts`. Without this the extension on disk never matches, every
    // relative specifier fails, and — because a failed relative specifier is a
    // missing edge — a repository written the modern way scans to a graph with
    // every file unknown and no edges, and no error says so.
    extensionAlias: {
      '.js': ['.ts', '.tsx', '.js', '.jsx'],
      '.mjs': ['.mts', '.mjs'],
      '.cjs': ['.cts', '.cjs'],
    },
    // Real paths, so a workspace symlink lands on the package's own directory
    // and its files are repository files like any other.
    symlinks: true,
    builtinModules: true,
  };
  const runtime = new ResolverFactory(moduleOptions);
  const configured = tsconfig && tsconfig !== 'auto' ? {
    ...moduleOptions, tsconfig: { configFile: tsconfig, references: 'auto' as const },
  } : undefined;
  const modules = configured ? runtime.cloneWithOptions(configured) : runtime;
  const custom = options.conditionNames === undefined && configured && tsconfig ? customConditionsFor(tsconfig) : undefined;
  return {
    runtimeFor: custom ? conditioned(runtime, moduleOptions, custom) : () => runtime,
    options,
    modulesFor: custom && configured ? conditioned(modules, configured, custom) : () => modules,
    exact: runtime.cloneWithOptions({ extensionAlias: {} }),
    canonical: new Map(),
    against: undefined,
    emitted: emittedFrom(),
    asking: { file: undefined, answers: new Map() },
    listed: undefined,
  };
}

/**
 * `modulesFor` over one factory: a file's custom conditions select a clone that
 * adds them, and files whose configs agree share it. Asked once per file, since
 * `resolveTo` asks a file's requests together.
 */
function conditioned(
  modules: ResolverFactory,
  moduleOptions: NapiResolveOptions,
  customOf: (file: string) => readonly string[],
): (from: string) => ResolverFactory {
  const defaults = moduleOptions.conditionNames ?? [];
  const bySet = new Map<string, ResolverFactory>();
  let last: { from: string; factory: ResolverFactory } | undefined;
  return (from) => {
    if (last?.from === from) return last.factory;
    const names = [...new Set([...defaults, ...customOf(from)])];
    let factory = modules;
    if (names.length > defaults.length) {
      const key = names.join('\0');
      factory = bySet.get(key) ?? modules.cloneWithOptions({ ...moduleOptions, conditionNames: names });
      bySet.set(key, factory);
    }
    last = { from, factory };
    return factory;
  };
}

export interface Request {
  readonly resolvers: Resolvers;
  /** Repository root. The answer is relative to it, or there is no answer. */
  readonly root: string;
  /** The absolute path of the file the specifier was written in. */
  readonly from: string;
  /** The specifier, already reduced to something resolvable by `requestOf`. */
  readonly request: string;
}

/**
 * Where a specifier points, repository-relative, or nothing.
 *
 * Nothing covers three situations a caller does not need to tell apart: a
 * builtin, a package outside the repository, and a specifier no resolution
 * reached. None of them can be in a diff of this repository.
 */
export function resolveTo(input: Request): string | undefined {
  const { resolvers, root, from, request } = input;
  if (isDeclaration(from)) return undefined;

  // The importing file, not its directory. Under project references the config
  // that governs a file is chosen by matching the file against each referenced
  // project's `include` and `exclude`, so the two halves of a `src/` directory
  // can sit under `paths` that disagree — and a directory key would hand one
  // half the other's answer, silently, by caller order.
  //
  // The file is the memo rather than a prefix of its keys. A caller that has
  // moved on to another file can never read these answers again, so they are
  // dropped where they stop being answers ([`Asking`](#asking)).
  const { asking } = resolvers;
  if (asking.file !== from) {
    asking.file = from;
    asking.answers.clear();
  }

  const known = asking.answers.get(request);
  if (known !== undefined) return known ?? undefined;

  const answer = resolved(resolvers, root, from, request);
  asking.answers.set(request, answer ?? null);
  return answer;
}

function resolved(resolvers: Resolvers, root: string, from: string, request: string): string | undefined {
  const project = resolvers.modulesFor(from);
  const runtime = resolvers.runtimeFor(from);
  const directory = dirname(from);
  const packageRequest = !request.startsWith('.') && !isAbsolute(request);
  const { tsconfig, conditionNames } = resolvers.options;
  const resolveSources = native()?.resolveSources;
  const nativeTarget = resolveSources && (() =>
    resolveSources(root, relative(root, from), [request], holds(resolvers), tsconfig, conditionNames && [...conditionNames])[0] || undefined);
  // The npm binding can also report a success beyond an active null entry.
  // The native runtime resolver distinguishes that refusal from a package miss.
  if (nativeTarget && packageRequest && (tsconfig === undefined || tsconfig === 'auto')) {
    const target = nativeTarget();
    return target === undefined || isAbsolute(target) ? undefined : target;
  }
  for (const resolver of [project, resolvers.exact]) {
    // Only the configured resolver may fill OXC's per-importer project cache.
    let path = found(() => resolver === project && project !== runtime
      ? resolver.resolveFileSync(from, request)
      : resolver.sync(directory, request));
    if (path === null) return undefined;
    const declaration = path !== undefined && isDeclaration(path);
    // The npm binding returns diagnostic strings for package misses and malformed
    // entries alike. The native resolver owns the typed refusal and the root retry.
    const packageMiss = packageRequest && path === undefined;
    if (declaration || packageMiss) {
      if (nativeTarget) {
        const target = nativeTarget();
        path = target && resolve(root, target);
      } else if (declaration) {
        path = found(() => runtime.sync(directory, request));
      }
    }
    if (typeof path === 'string' && !isDeclaration(path)) {
      const { disk, file } = landed(resolvers, root, path);
      if (file === undefined) return undefined;
      if (!caseFolded(request, disk) && !isDeclaration(disk)) return file;
    }
    // The exact resolver has different export conditions. It cannot supply
    // a lower-priority branch after the active conditions chose a declaration.
    if (declaration || packageMiss) return undefined;
  }
  return undefined;
}

/** The caller's listing as the addon asks it, one file at a time. */
function holds({ listed }: Resolvers): ((file: string) => boolean) | undefined {
  return listed && ((file) => listed.has(file));
}

/** A file path, null for a builtin, or undefined when resolution missed. */
function found(lookup: () => ResolveResult): string | null | undefined {
  try {
    const result = lookup();
    return result.builtin === undefined ? result.path : null;
  } catch {
    return undefined;
  }
}

/**
 * A resolved path as the filesystem spells it, and where that is in the tree.
 *
 * macOS and Windows match filenames without regard to case, so `./legacy.js`
 * beside a `Legacy.tsx` resolves — to `legacy.tsx`, a path no directory listing
 * will ever produce. Recording it as written puts *two* nodes in the graph for one
 * file on disk, and the importer hangs off the phantom: a diff naming
 * `Legacy.tsx` then reaches nobody. That is the one failure this whole structure
 * is built to refuse, and it is invisible on a case-sensitive CI machine where the
 * specifier simply would not have resolved.
 *
 * Memoised because a scan resolves the same handful of shared modules from every
 * file in the repository: the spelling is a syscall, and the repository path is a
 * string the whole edge list would otherwise hold a separate copy of
 * ([`Landing`](#Landing)).
 *
 * The root is checked rather than assumed. A repository path is only an answer
 * relative to the root it was measured from, and one `Resolvers` outliving a
 * change of root would otherwise hand back paths belonging to the old one.
 * Nothing in this package does that today; the guard costs a comparison per
 * landing and removes the question.
 */
function landed(resolvers: Resolvers, root: string, path: string): Landing {
  const { canonical } = resolvers;
  if (resolvers.against !== root) {
    resolvers.against = root;
    canonical.clear();
  }

  const known = canonical.get(path);
  if (known !== undefined) return known;

  // FIXME: the npm binding takes no file system, so the rule reads back what it
  // found on disk and disagrees with the native resolver, which reads `outDir`
  // through `rootDir`, wherever the build and the source part: output never
  // built, or a source added since the build, is not found; a stale
  // `dist/utils.js` the resolver tries before `dist/utils/index.js` answers
  // for a source that is now a directory; a config git ignores declares here;
  // and an `outDir` that links out of the package is followed before the
  // layout is read. Taint resolves through here, so a specifier a diff adds
  // toward a sibling package can land where the scan does not.
  const found = realPath(path);
  const source = resolvers.emitted(found);
  const disk = source === undefined || source === null ? found : realPath(source);
  const landing: Landing = { disk, file: source === null ? undefined : nativePaths().repositoryPath(root, disk, holds(resolvers)) ?? undefined };
  canonical.set(path, landing);

  return landing;
}

/**
 * A path with every symlink followed and every name spelled as the disk spells
 * it, or the path itself when it is not there.
 *
 * The native call rather than the JavaScript one, because only the native one
 * corrects case on the two platforms that need it corrected.
 */
export function realPath(path: string): string {
  try {
    return realpathSync.native(path);
  } catch {
    return path;
  }
}
