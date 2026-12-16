import { dirname, resolve } from 'node:path';
import { instrument, type InstrumentMode } from '../instrument/index.js';
import { instrumentTransformed } from '../instrument/transformed.js';
import { carriesTheFile } from './carried-text.js';
import { heldOriginal, loadsAll, markedId, markLoaded, placeModule, planModule, type Captured } from './captured-modules.js';
import { recordedBlocks } from './coverage-rows.js';
import { fileOrNone, insideRoot, mayTake, projectPath } from './instrumented-modules.js';
import { comparedText } from './served-text.js';
import { handedTexts } from './source-lines.js';
import type { UnmappedStep } from './unmapped-transforms.js';

/** The map a transform at the end of a pipeline is handed back to every source it came from: Vite's `getCombinedSourcemap()`. */
export interface ComposedMap {
  readonly sources: readonly (string | null)[];
  readonly sourceRoot?: string;
  /** The text of each source, where the map carries it: for the file, what the first step was handed. */
  readonly sourcesContent?: readonly (string | null)[] | undefined;
  readonly mappings: string;
}

/** A module whose probes a transform placed after the project's own, and the map from its text back to theirs. */
export interface CapturedAfter extends Captured {
  /** The map from `code` back to the text it was handed, one source. */
  readonly mappings?: string;
  /** With `carry`, the composed map's `mappings` moved onto `code`, its sources and names as they were. */
  readonly carried?: string;
}

/** What {@link captureAfter} is told beyond the text and its map. */
interface AfterOptions {
  /** The modules marked as loaded rather than probed, as {@link placeModule} reads it. */
  readonly unprobed?: ((file: string) => boolean) | undefined;
  /** Answer the composed map moved onto the probed text, for a runner no bundler composes maps for. */
  readonly carry?: boolean;
  readonly original?: (path: string) => string;
  /** The steps ahead of this one that wrote the module and returned no map: {@link unmappedSteps}. */
  readonly unmapped?: readonly UnmappedStep[];
  /** How this seam's project has its transforms write a map, for the error that has none. */
  readonly remedy?: string;
  /**
   * The import asked for a module built from the file, such as `?raw` or a
   * single-file component's block, rather than the file itself: one whose map
   * leads back to the file is placed through it, and any other is marked as
   * loaded, so an edit to the file selects every test that loaded it.
   */
  readonly variant?: boolean;
}

const REMEDY = 'Have them write a source map';

/** A refusal of the map back to the file: a seam that can run the transforms again on the probed text answers it so. */
export class MapRefusal extends Error {}

/**
 * Place probes in transformed code using the original file's region order.
 * The composed map places each authored region. A region with no origin
 * fires on load. An unmappable variant gets a load mark. Other transforms
 * that cannot place the file report which mapping or plugin failed.
 */
export function captureAfter(
  root: string,
  path: string,
  code: string,
  include: (file: string) => boolean,
  mode: InstrumentMode | undefined,
  map: (() => ComposedMap | undefined) | undefined,
  options: AfterOptions = {},
): CapturedAfter | undefined {
  if (mode === 'loads') {
    return captureAfter(root, path, code, () => false, undefined, map, { ...options, unprobed: loadsAll(root, include, options.unprobed) });
  }
  const { unprobed, carry = false, original: read = comparedText, unmapped = [], remedy = REMEDY, variant = false } = options;
  // Under `node_modules`, `include` is asked first: no map there is read.
  if (!mayTake(path, (file) => include(file) || (unprobed !== undefined && insideRoot(root, file) && unprobed(file)))) return undefined;
  const disk = fileOrNone(path, read);
  // The file is read once: every step below that asks for it again is handed this text.
  const original = disk === undefined ? read : heldOriginal(path, disk, read);
  if (disk === undefined || handedTexts(disk).includes(code)) {
    return placeModule(root, path, code, include, unprobed, mode, original);
  }
  const plan = planModule(root, path, disk, include, original, unprobed);
  if (plan === undefined) return undefined;
  const { frame, file, id } = plan;
  const named = projectPath(root, path);
  const unread = { file, id, sourceDigest: frame.sourceDigest, instrumented: false, blocks: [] };
  // The mark follows the last line, so no column moves: a map is composed only to carry.
  if (plan.marked) {
    const carried = carry ? map?.() : undefined;
    return { module: unread, code: markLoaded(code, id), ...(carried ? { carried: carried.mappings } : {}) };
  }
  const composed = map?.();
  const texts = handedTexts(disk);
  const rewrote = unmapped.filter((step) => step.loaded === undefined || !texts.includes(step.loaded));
  const source = mapsBack(path, code, composed);
  const lost = source !== undefined && source >= 0 && !carriesTheFile(composed!.sourcesContent?.[source], texts, file, mode);
  // A module built from the file whose code no map leads back from, such as
  // the file's text as a string, holds none of the file's code to place a
  // region in, and depends on all of it: marked, as `unprobed` marks a module.
  if (variant && (rewrote.length > 0 || source === undefined || source < 0 || lost)) {
    const marked = markedId(projectPath(root, path), disk);
    return { module: { ...unread, id: marked }, code: markLoaded(code, marked), ...(carry && composed ? { carried: composed.mappings } : {}) };
  }
  if (rewrote.length > 0) {
    const plugins = rewrote.map((step) => `\`${step.plugin}\``).join(', ');
    const what = rewrote.every((step) => step.nulled)
      ? 'returned `map: null`, which says it moved nothing, and moved the file\'s lines'
      : 'rewrote the file and returned no source map, which Vite reads as moving nothing';
    throw new Error(
      `\`${named}\`: ${rewrote.length === 1 ? 'the plugin' : 'the plugins'} ${plugins} ahead of the probes ${what}, ` +
        'so the map back to the file names code that is not there. ' +
        `Have ${rewrote.length === 1 ? 'it' : 'each'} return the map of what it wrote, or leave the file out of \`include\`.`,
    );
  }
  if (source === undefined) {
    throw new MapRefusal(
      `\`${named}\`: the transforms ahead of the probes rewrote the file and left no map back to it, ` +
        `so no region of it can be placed in what they wrote. ${remedy}, or leave the file out of \`include\`.`,
    );
  }
  if (lost) {
    throw new MapRefusal(
      `\`${named}\`: the map back to the file carries a text for it that is not the file on disk, on a line a region sits on: ` +
        'a step ahead of the probes, such as a `load` hook, rewrote that line and returned no map or `map: null`, so the map names lines ' +
        `the author never wrote. Have that step return the map of what it wrote, or leave the file out of \`include\`.`,
    );
  }
  const done = instrumentTransformed(disk, code, { file, mappings: source === -1 ? '' : composed!.mappings, source: Math.max(source, 0) }, id, { ...(mode === undefined ? {} : { mode }), carry });
  if (done === undefined) {
    // The file itself cannot be cut, so the reader cuts nothing from it either:
    // the probe of loading it is all it can hold, as when the probes go in first.
    if (instrument(disk, file, id) === undefined) {
      return { module: unread, code: markLoaded(code, id), ...(carry && composed ? { carried: composed.mappings } : {}) };
    }
    // The file can be cut and what the transforms wrote cannot be parsed: a
    // mark would be read back as the module's region alone run, every other
    // region never, so a test that ran them would go unselected.
    throw new Error(
      `\`${named}\`: the transforms ahead of the probes wrote text the instrumenter cannot parse, so no region of the file ` +
        'can be placed in it. Have them write JavaScript, or leave the file out of `include`.',
    );
  }
  // Code a map carries to nothing is a module of types compiled to a prologue,
  // which has only the module's region; a file with more was rewritten, and
  // its map lost on the way, unless what was written holds none of its code.
  if (source === -1 && /\S/.test(code) && done.blocks.length > 1) {
    const left = leftOf(code, file, id);
    if (left !== undefined) {
      const carried = carry ? { carried: composed!.mappings } : {};
      if (left === 'reference') {
        const blocks = recordedBlocks(done.blocks, frame, disk, mode ?? 'presence');
        return { module: { ...unread, instrumented: true, blocks }, code: markLoaded(code, id, done.blocks.length), ...carried };
      }
      const marked = markedId(named, disk);
      return { module: { ...unread, id: marked }, code: markLoaded(code, marked), ...carried };
    }
    throw new MapRefusal(
      `\`${named}\`: the transforms ahead of the probes rewrote the file and handed on a map with no mappings, ` +
        `so no region of it can be placed in what they wrote. ${remedy}, or leave the file out of \`include\`.`,
    );
  }
  return {
    module: { ...unread, instrumented: true, blocks: recordedBlocks(done.blocks, frame, disk, mode ?? 'presence') },
    code: done.code,
    ...(done.module ? {} : { script: { at: done.headerAt } }),
    mappings: done.mappings,
    ...(done.carried === undefined ? {} : { carried: done.carried }),
  };
}

/** React's calls for an export of a `"use client"` or `"use server"` module whose code runs in another build. */
const REFERENCE = /\b(?:registerClientReference|createServerReference)\(/;
/** The server's stand-in for a client export, as the instrumenter names it, whose whole body refuses the call. */
const STAND_IN = 'registerClientReference.arg0';
const REFUSES = /^[^{]*\{\s*throw\b/;

/**
 * What a step that returned an empty map left of `file` in `code`, where that
 * is none of the code in the file's regions; `undefined` where it may be some.
 *
 * - `reference`: React's references to the module's exports. Its code runs in
 *   another build, whose probes report it, so here the module region alone ran.
 * - `load`: no function and no branch, such as the bare imports that
 *   `@vitejs/plugin-rsc` scans. Loading it is all there is to record, and
 *   which code of the file that ran is not known, so it depends on all of it.
 */
function leftOf(code: string, file: string, id: string): 'reference' | 'load' | undefined {
  const inside = instrument(code, file, id)?.blocks.slice(1);
  const none = inside?.every(({ name, start, end }) => name === STAND_IN && REFUSES.test(code.slice(start, end)));
  if (none !== true) return undefined;
  return REFERENCE.test(code) ? 'reference' : 'load';
}

/**
 * Which of `map`'s sources is `path`, the file `code` was written from; `-1`
 * where nothing need be placed through it, and `undefined` where nothing
 * leads back. A text with no code in it, or code the map carries to nothing,
 * such as what a module of types compiles to, has no map to name the file in:
 * the probe of loading it is all it can hold, and every region of the file
 * fires with it.
 */
export function mapsBack(path: string, code: string, map: ComposedMap | undefined): number | undefined {
  if (!/\S/.test(code) || (map !== undefined && !/[^;,]/.test(map.mappings))) return -1;
  const source = map?.sources.findIndex((name) => name !== null && resolve(dirname(path), map.sourceRoot ?? '', name) === path) ?? -1;
  return source === -1 ? undefined : source;
}

