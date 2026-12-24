/**
 * One way to cut a module into regions, run by the transform that places the
 * probes and again by the join that reads them.
 *
 * Placing probes is deterministic: one text, one path and one mode give one
 * set of ordinals. So nothing a transform learns about a module has to be kept
 * for the run that drains its counters. The probes report an id that names the
 * file and the text they were placed on, and the join reads that file, checks
 * that it is still that text, and cuts it again. A Storybook built on Monday
 * and driven on Tuesday is joined against the checkout as it is on Tuesday;
 * where a file has moved on since the build, the digest says so, and the
 * module is recorded as unread rather than read against the wrong text.
 */

import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { digestString } from '../digest.js';
import { instrument, type InstrumentMode, type ModuleId } from '../instrument/index.js';
import { recordedBlocks } from './coverage-rows.js';
import moduleIds from './module-id.cjs';
import { fileOrNone, insideRoot, isMissing, projectPath, type CapturedModule } from './instrumented-modules.js';
import { comparedText, peekedText } from './served-text.js';
import { handedTexts, rawFrame, type RawFrame } from './source-lines.js';

/** A module cut into regions, and the text that carries its probes. */
export interface Captured {
  readonly module: CapturedModule;
  /**
   * The text to run. Where the instrumenter could not read the text, it runs
   * marked as loaded ({@link markLoaded}) and the module is recorded as not
   * instrumented, so a change to it selects every test that loaded it.
   */
  readonly code: string;
  /** The file is on disk, and the text handed over is not it, nor it with its map comments blanked: see {@link rawFrame}. */
  readonly changed?: true;
  /**
   * `code` was read and neither imports nor exports, as CommonJS does: what
   * it takes ahead of its own code must not be an `import`, which would make it
   * a module. `at` is where that goes, past the directive prologue, in UTF-16
   * code units. Absent where it is a module, and where it was marked rather
   * than read.
   */
  readonly script?: { readonly at: number };
}

/**
 * Where one module's probes go, as a transform is handed it.
 *
 * `path` is the absolute file the text came from, and `code` that text before
 * any other transform touched it. The id the probes report is the file's
 * repository-relative path and the digest of `code`, `path@digest`: all the
 * join needs to cut the same module again. `file` is the project path the
 * regions are read under, whose extension decides how the text is parsed.
 * A module inside `root` that `unprobed` names, under the name it was handed or
 * the one its frame reads under, is marked as loaded instead, and its id is
 * {@link markedId}.
 * `undefined` when neither `include` nor `unprobed` accepts the module under
 * any name {@link rawFrame} could give it.
 */
export function planModule(
  root: string,
  path: string,
  code: string,
  include: (file: string) => boolean,
  original: (path: string) => string = readOriginal,
  unprobed?: (file: string) => boolean,
): PlannedModule | undefined {
  // A module outside the checkout has no project path to be marked under.
  const marks = unprobed && ((file: string) => insideRoot(root, file) && unprobed(file));
  // A marked module stays in the checkout too: a map naming a source outside it
  // would record the mark under a path that leaves it.
  const pathMarked = marks?.(path) === true;
  const accepts =
    marks === undefined
      ? include
      : (file: string) => (marks(file) || include(file)) && (!pathMarked || insideRoot(root, file));
  const frame = rawFrame(code, path, accepts, original);
  if (frame === undefined) return undefined;
  const proof = frame.verifiedSource;
  const at = projectPath(root, path);
  // `unprobed` wins, because a probe in a module whose functions leave the
  // process throws where it lands.
  const marked = marks !== undefined && (marks(frame.file) || marks(path));
  // For a module admitted through its map, the map is part of the text identity.
  const identity = proof === undefined ? code : `${code}\0${proof}`;
  return { frame, file: projectPath(root, frame.file), id: marked ? markedId(at, identity) : moduleId(at, identity), marked };
}

/** What {@link planModule} decided: the file the regions are read under, the id the probes report, and whether it is marked rather than probed. */
export interface PlannedModule {
  readonly frame: RawFrame;
  readonly file: string;
  readonly id: ModuleId;
  /** No probe goes in: the module runs with {@link markLoaded}'s mark at its end. */
  readonly marked: boolean;
}

/** Cut one module, as a transform is handed it, and place its probes where {@link planModule} put them. */
export function captureModule(
  root: string,
  path: string,
  code: string,
  include: (file: string) => boolean,
  mode: InstrumentMode | undefined,
  original: (path: string) => string = readOriginal,
): Captured | undefined {
  return placeModule(root, path, code, include, undefined, mode, original);
}

/**
 * Mark one module as loaded, as a transform is handed it, without probing it.
 *
 * For product source no probe may sit in (see {@link markLoaded}): `loaded`
 * names it, under any name {@link rawFrame} could give it, as `include` names
 * the modules {@link captureModule} probes. The module is recorded as not
 * instrumented, so every test that loaded it declares its text, and a change
 * to it selects them. Its id is {@link markedId}, so the join reads it as
 * marked too. `undefined` when `loaded` refuses it.
 */
export function markModule(
  root: string,
  path: string,
  code: string,
  loaded: (file: string) => boolean,
  original: (path: string) => string = readOriginal,
): Captured | undefined {
  return placeModule(root, path, code, () => false, loaded, undefined, original);
}

/**
 * Place one module, as every seam's transform is handed it, where
 * {@link planModule} put it: marked as loaded, as the file's text, probed, or `undefined` when
 * neither `include` nor `unprobed` accepts it.
 */
export function placeModule(
  root: string,
  path: string,
  code: string,
  include: (file: string) => boolean,
  unprobed: ((file: string) => boolean) | undefined,
  mode: InstrumentMode | undefined,
  original: (path: string) => string = readOriginal,
): Captured | undefined {
  if (mode === 'loads') {
    return placeModule(root, path, code, never, loadsAll(root, include, unprobed), undefined, original);
  }
  const plan = planModule(root, path, code, include, original, unprobed);
  if (plan === undefined) return undefined;
  const text = plan.marked ? undefined : textOf(path, code, original);
  return placePlan(code, text === undefined ? plan : { ...plan, id: textId(projectPath(root, path), text), marked: true }, mode);
}

/** The text of the file at `path`, where `code` is a module that is that text as a string. */
function textOf(path: string, code: string, original: (path: string) => string): string | undefined {
  if (!code.startsWith('export default "')) return undefined;
  const disk = fileOrNone(path, original);
  return disk !== undefined && holdsText(code, handedTexts(disk)) ? disk : undefined;
}

/** Whether `code` does nothing but export one of `texts` as a string: what Vite writes for `?raw`, and a bundler's raw loader for the file. */
export function holdsText(code: string, texts: readonly string[]): boolean {
  const string = /^export default (".*");?\s*$/s.exec(code)?.[1];
  if (string === undefined) return false;
  try {
    return texts.includes(JSON.parse(string) as string);
  } catch {
    // More than one string, or an escape JSON has not: not that module.
    return false;
  }
}

function placePlan(code: string, plan: PlannedModule, mode: Exclude<InstrumentMode, 'loads'> | undefined): Captured {
  const { frame, file, id } = plan;
  const { sourceDigest } = frame;
  const changed = frame.changed === undefined ? {} : { changed: frame.changed };
  if (plan.marked) {
    return { module: { file, id, sourceDigest, instrumented: false, blocks: [] }, code: markLoaded(code, id), ...changed };
  }
  const done = instrument(code, file, id, mode === undefined ? {} : { mode });
  return {
    module: done === undefined
      ? { file, id, sourceDigest, instrumented: false, blocks: [] }
      : { file, id, sourceDigest, instrumented: true, blocks: recordedBlocks(done.blocks, frame, code, mode ?? 'presence') },
    code: done?.code ?? markLoaded(code, id),
    ...changed,
    ...(done?.module === false ? { script: { at: done.headerAt } } : {}),
  };
}

const never = (): boolean => false;

/**
 * Under `loads`, every module `include` or `unprobed` accepts is marked as
 * loaded and none is probed. A module outside `root` has no project path to
 * be marked under, as {@link planModule} says, and is left as it is.
 */
export function loadsAll(root: string, include: (file: string) => boolean, unprobed: ((file: string) => boolean) | undefined) {
  return (file: string) => insideRoot(root, file) && (include(file) || unprobed?.(file) === true);
}

function readOriginal(path: string): string {
  return comparedText(path);
}

/**
 * The reader of files that answers `path` with `text`, already read, and reads
 * any other: how a seam's half that read the file hands it to the half that
 * places its probes, so a module is read from disk once.
 */
export function heldOriginal(
  path: string,
  text: string | undefined,
  other: (at: string) => string = readOriginal,
): (at: string) => string {
  return text === undefined ? other : (at) => (at === path ? text : other(at));
}

/** The id the probes on `code`, read from `path`, report. */
export function moduleId(path: string, code: string): ModuleId {
  return `${path}@${digestOf(code)}`;
}

/**
 * The id a module marked as loaded reports: `path@~digest`. Its text could
 * carry probes, but none was placed on it, so the join must not cut it into
 * regions again; the mark says so.
 */
export function markedId(path: string, code: string): ModuleId {
  return `${path}@${MARKED}${digestOf(code)}`;
}

const MARKED = '~';

/**
 * The id a module that is the file's text as a string reports: `path@=digest`.
 * None of the file's code is in it, so it says nothing of which regions ran,
 * and a file the same run also loads as code keeps the regions that code ran.
 */
export function textId(path: string, code: string): ModuleId {
  return `${path}@=${digestOf(code)}`;
}

/**
 * Mark a module as loaded without probing it, where no probe may sit in it:
 * its functions cross into another realm as text. One call after the text, at
 * module scope, logs the module's own region as {@link instrument}'s header
 * does, so an edit to the module selects every test that loaded it. Take `id`
 * from {@link planModule} or {@link markedId}. Give `regions`, the module's
 * count, where the same realm may also hold it probed under `id`: the runtime
 * drops what an id entered when it is registered again with another count.
 */
export function markLoaded(source: string, id: ModuleId, regions?: number): string {
  return `${source}\n;globalThis.__VA__.m(${JSON.stringify(id)}${regions === undefined ? '' : `,${regions}`});`;
}

/**
 * A text a transformer that places the probes itself handed back, with
 * {@link markLoaded}'s mark at its end when no probe for `id` is in it.
 *
 * The instrumenter crate places nothing in a module it cannot parse, and the
 * transformer runs that module as it is: unmarked, a test that loaded it would
 * not hold it. The mark reports `id` as {@link markedId} spells it, `path@~digest`,
 * because no probe was placed whatever the reason: under the plain `id` the
 * transformer was handed, a text that does parse would be cut into regions
 * again and read back as probed, with only its own region run. The probes write
 * their id into the text, so its absence is the whole test, and the mark
 * follows the last line, so no mapping the transformer wrote moves.
 */
export function markUnplaced(code: string, id: ModuleId): string {
  if (code.includes(id)) return code;
  const at = id.lastIndexOf('@');
  return markLoaded(code, id.startsWith(MARKED, at + 1) ? id : `${id.slice(0, at)}@${MARKED}${id.slice(at + 1)}`);
}

/** The hex half of a text's digest: a digest has no `@` in it, so the last one in an id is the separator. */
function digestOf(code: string): string {
  const digest = digestString(code);
  return digest.slice(digest.indexOf(':') + 1);
}

/**
 * Cut every module the ids name again, from the checkout under `root`.
 *
 * An id names a file and the text its probes were placed on. A file whose
 * text is still that text — as it is, or as a dev server hands it over — is
 * cut exactly as the transform cut it. A file that has moved on since the
 * build is recorded as not instrumented, under the digest of the text its id
 * names, so the edit selects its tests: its ordinals were placed on a text
 * that no longer exists, and a consumer that widens over it is right where one
 * that read them against the new text would be wrong. A file that is gone, and
 * an id that names no text, are left out: the test that entered them is a test
 * whose evidence cannot be placed, which the caller already records as
 * incomplete.
 */
export async function deriveModules(
  root: string,
  ids: Iterable<ModuleId>,
  mode: InstrumentMode | undefined,
): Promise<ReadonlyMap<ModuleId, CapturedModule>> {
  const found = new Map<ModuleId, CapturedModule>();
  // A suite's journals can name tens of thousands of modules: a read for each
  // at once runs out of file descriptors, so a few readers share the list.
  const pending = new Set(ids).values();
  const reader = async () => {
    for (const id of pending) {
      const module = await deriveModule(root, id, mode);
      if (module !== undefined) found.set(id, module);
    }
  };
  await Promise.all(Array.from({ length: READERS }, reader));
  return found;
}

/** How many files {@link deriveModules} reads at once. */
const READERS = 64;

const { ID } = moduleIds;

/** The repository-relative path an id names, or the whole id when it names no digest. */
export const pathOf: (id: ModuleId) => string = moduleIds.pathOf;

async function deriveModule(
  root: string,
  id: ModuleId,
  mode: InstrumentMode | undefined,
): Promise<CapturedModule | undefined> {
  const parts = ID.exec(id);
  if (parts === null) return undefined;
  const [, file, marked, digest] = parts as unknown as [string, string, string, string];
  const path = resolve(root, file);
  let disk: string;
  try {
    disk = peekedText(path) ?? await readFile(path, 'utf8');
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
  // What was loaded is the text the id names, which the checkout may have moved on from.
  const sourceDigest = digestString(disk).replace(digestOf(disk), digest) as CapturedModule['sourceDigest'];
  const unread = { file, id, sourceDigest, instrumented: false, blocks: [] };
  // The file's text holds none of its code: there is nothing to cut.
  if (moduleIds.isText(id)) return unread;
  // The reporting module was accepted under one of the names its frame reads.
  const original = heldOriginal(path, disk);
  const unprobed = marked === MARKED ? () => true : undefined;
  const texts = handedTexts(disk);
  const sameText = texts.find((code) => digestOf(code) === digest);
  for (const code of sameText === undefined ? texts : [sameText]) {
    const plan = planModule(root, path, code, () => true, original, unprobed);
    if (plan?.id === id) return placePlan(code, plan, mode === 'loads' ? undefined : mode).module;
  }
  return unread;
}
