/**
 * The code map: the package graph folded into nested areas, a dozen or so to
 * a page, so a checkout of a thousand packages is read from the top down.
 *
 * Both halves are the addon's. `variance index` folds the map once, beside the
 * source index it is folded from, because the fold reads every record and a
 * question should not; a question then reads one page. Nothing here computes:
 * it finds the index, calls the addon, and returns what it answered.
 */

// compass: variance-authority.reach.relations

import { native, nativeRefusal } from './addon.js';
import { openWorkspace } from './checkout-texts.js';
import { conventionsOff } from './conventions.js';
import type {
  NativeDeclaredRoleCheck,
  NativeOrientLayers,
  NativeOrientMapAnswer,
  NativeOrientMapPrepared,
  NativeOrientShipped,
} from './native-orient.js';
import type { NativeOrientFileCycles } from './native-orient-cycles.js';
import type { NativeOrientCut, NativeOrientMoving, NativeOrientWithout } from './native-orient-without.js';
import type { NativeOrientEntrypoint, NativeOrientPackageFolders, NativeOrientRoles } from './native-orient-roles.js';
import type { SourceUpdate } from './published.js';
import { sourceIndexPath } from './source-index.js';
import { declaredEntrypoints } from './test-selection/entrypoints.js';
import { declaredTsconfig } from './typescript.js';

function entry<Name extends 'prepareOrientMap' | 'orientMapPage' | 'orientLayers' | 'orientShipped' | 'orientRoles' | 'orientPackageFolders' | 'orientFileCycles' | 'orientLayersWithout' | 'orientLayersMoving' | 'nearestDirectories' | 'checkDeclaredRoles'>(name: Name) {
  const scanner = native();
  const call = scanner?.[name];
  if (scanner === undefined || call === undefined) {
    throw new Error(
      `the code map is made by the native scanner, and ${nativeRefusal() ?? `the scanner that loaded has no \`${name}\`; build it again`}`,
    );
  }
  return call.bind(scanner) as NonNullable<typeof call>;
}

/** The code map prepared from the index at `index`; absent when there is no index. */
export interface PreparedCodeMap {
  readonly index: string;
  readonly prepared?: NativeOrientMapPrepared;
}

/**
 * Fold the checkout's source index into its code map and keep it beside the
 * index. A checkout with no package to fold keeps no map and says why.
 *
 * `scanned` is the update that published the index: its listing of the
 * checkout is carried, and when git could not give it one, git is not asked
 * again. Without it, git lists the checkout for the map, and the result says so.
 */
export async function prepareCodeMap(
  root: string,
  index: string = sourceIndexPath(root),
  scanned?: Pick<SourceUpdate, 'listing'>,
): Promise<PreparedCodeMap> {
  const carried = scanned?.listing?.prepareOrientMap?.bind(scanned.listing);
  // A manifest's entry lands where the scan that built the index put it.
  const tsconfig = declaredTsconfig(root);
  const workspaces = openWorkspace(root).declares();
  // Where the roots no manifest offers start: an application's pages, a script.
  const entrypoints: NativeOrientEntrypoint[] = [...(declaredEntrypoints(root) ?? [])].map(([directory, patterns]) => ({ directory, patterns }));
  const prepared = await (carried !== undefined
    ? carried(root, index, workspaces, tsconfig, entrypoints)
    : entry('prepareOrientMap')(root, index, scanned !== undefined && scanned.listing === undefined ? true : null, workspaces, tsconfig, entrypoints));
  return prepared === null ? { index } : { index, prepared };
}

/** One page of the code map, and the index it was folded from. */
export interface CodeMapRead {
  readonly index: string;
  /** Absent when no map is kept beside the index. */
  readonly answer?: NativeOrientMapAnswer;
}

/** The top page of the checkout's code map, or the page of `area` (`4.1`). */
export function codeMapPage(root: string, area?: string): CodeMapRead {
  const index = sourceIndexPath(root);
  const answer = entry('orientMapPage')(index, area ?? null);
  return answer === null ? { index } : { index, answer };
}

/**
 * Every package's dependency layer from the code map kept beside `index`,
 * which is the checkout's own when none is named. Absent when no map is kept
 * there, so a base that was never indexed is not read as a checkout in which
 * nothing moved.
 */
export function packageLayers(root: string, index: string = sourceIndexPath(root)): NativeOrientLayers | undefined {
  return entry('orientLayers')(index) ?? undefined;
}

/**
 * The files the code map read as shipped — every counted file its fold did
 * not put on the tests' side — kept beside `index`. Absent when no map is kept
 * there.
 */
export function shippedFiles(root: string, index: string = sourceIndexPath(root)): NativeOrientShipped | undefined {
  return entry('orientShipped')(index) ?? undefined;
}

/** What a roles question asks: the directory, files to name, and how many loose ends and routes to list. */
export interface RolesAsk {
  /** Repository-relative; every counted file when absent. */
  readonly from?: string;
  readonly files?: readonly string[];
  readonly limit: number;
}

/**
 * What each counted file under `ask.from` is for — production, test, support
 * or a loose end — with the roots that reach them and the routes a file
 * convention or a route table gives, from the code map's state kept beside `index`. Absent when none is kept there: no map, or a checkout
 * git does not list, whose map is never updated and so keeps no state.
 */
export function codeRoles(root: string, ask: RolesAsk, index: string = sourceIndexPath(root)): NativeOrientRoles | undefined {
  return entry('orientRoles')(root, index, ask.from ?? null, ask.files ?? null, ask.limit, conventionsOff(root)) ?? undefined;
}

/**
 * Every package as its folders, at most 120 to a package: how many files of
 * each are production, test, support and loose ends, and which folders of the
 * same package it imports from. A folder stands for the files whose nearest
 * listed folder it is. Absent where {@link codeRoles} is.
 */
export function packageFolders(root: string, index: string = sourceIndexPath(root)): readonly NativeOrientPackageFolders[] | undefined {
  return entry('orientPackageFolders')(index) ?? undefined;
}

/** Whose cycles of files to name, and how many of them, with how many files of each. */
export interface FileCyclesAsk {
  /** Package names as {@link packageLayers} shows them; every package when absent. */
  readonly packages?: readonly string[];
  readonly limit: number;
  readonly files: number;
}

/**
 * The cycles of files in `ask.packages`, or in every package, each with the
 * weakest kind of import that closes it. Absent where {@link codeRoles} is.
 */
export function fileCycles(root: string, ask: FileCyclesAsk): NativeOrientFileCycles | undefined {
  return entry('orientFileCycles')(sourceIndexPath(root), ask.packages ?? null, ask.limit, ask.files) ?? undefined;
}

/** Which imports to leave out, and how many of the cycles of files they touch to name, with how many files of each. */
export interface LayersWithoutAsk {
  readonly cuts: readonly NativeOrientCut[];
  readonly limit: number;
  readonly files: number;
}

/**
 * Every package's layer, and the cycles of files that change, as the index
 * would give them once the imports in `ask.cuts` are gone. Nothing is written,
 * and nothing is said about behaviour. Absent where {@link codeRoles} is.
 */
export function layersWithout(root: string, ask: LayersWithoutAsk): NativeOrientWithout | undefined {
  return entry('orientLayersWithout')(sourceIndexPath(root), ask.cuts, ask.limit, ask.files) ?? undefined;
}

/**
 * Every package's layer as the index would give it once the files at `paths`,
 * each a file or a folder from the root, are in the package `to`. Nothing is
 * written, and nothing is said about behaviour. Absent where {@link codeRoles} is.
 */
export function layersMoving(root: string, paths: readonly string[], to: string): NativeOrientMoving | undefined {
  return entry('orientLayersMoving')(sourceIndexPath(root), paths, to) ?? undefined;
}

/**
 * Which of `directories` each path is under, by position, and `-1` where it is
 * under none: the rule a package owns its files by. `paths` are ids of the
 * strings `held`, as a record's dictionary and its path columns store them.
 */
export function nearestDirectories(directories: readonly string[], held: { readonly blob: Uint8Array; readonly offsets: Uint32Array }, paths: Uint32Array): Int32Array {
  return entry('nearestDirectories')(directories, held.blob, held.offsets, paths);
}

/**
 * The roles docs declare with `@testOnly` and `@production`, checked against
 * the shipped files kept beside `index`. Absent when there is no index.
 */
export async function declaredRoles(root: string, index: string = sourceIndexPath(root)): Promise<NativeDeclaredRoleCheck | undefined> {
  return (await entry('checkDeclaredRoles')(index)) ?? undefined;
}
