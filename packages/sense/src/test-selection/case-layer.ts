import { native } from '../addon.js';
import type { NativeCaseEdit, NativeCaseRunFiles, NativeCaseRunGiven } from '../native-journey.js';
import { linesOf, movedLines, type CaseLines } from './case-lines.js';
import { visitsOf } from './case-visits.js';
import { decodeSetExecutionIndex, encodeAsSetExecutionIndex, openSetColumns, openSetExecutionIndex, type OpenedSetExecutionIndex } from './execution-set-format.js';
import { whyAbsent } from './native-modules.js';
import type { Edit, EditOf } from './region-edit.js';

/**
 * What a run knows about the test files it was handed.
 *
 * `sameText` names the modules the run recorded from the text the index's
 * regions of them are named at; `sameBeforeText`, read only with `base`, the
 * ones it recorded from the text the before layer's cut of them is named at.
 * A module so named is cut, in the before layer, at the lines it was recorded at.
 */
export type CaseRunFiles = NativeCaseRunFiles;

export interface CaseLayers {
  /** The whole suite: this run laid over what the index held. */
  readonly merged: Buffer;
  /** The id of every case `merged` holds, in its order. */
  readonly cases: readonly string[];
  /** The cases this run recorded, by id. */
  readonly last: readonly string[];
  /** The cases of `last` whose files the run announced: a shard's index also holds what its seed carried. */
  readonly announced: readonly string[];
  /**
   * The cases this run replaced, for the files it announced, each as it stood
   * before it. Absent when there was no index to take them from.
   */
  readonly before?: Buffer;
  /** The file of every module `before` holds, in its order. Absent with `before`. */
  readonly beforeModules?: readonly string[];
  /** The modules of `before` cut at another text than the one they are named at, whose lines nothing could carry onto it. */
  readonly unlined?: readonly string[];
}

/**
 * Lay one run's case index over the one it replaces, whole in the addon, whose
 * `native/src/case_layer.rs` says which cases it replaces, retires and carries.
 *
 * `edit` answers, for a module both indexes hold, the edit between the texts
 * their regions were cut from. `undefined` is a text that could not be had, and
 * overwrites every held case of the module. Without `edit` both read as one text.
 */
export function layerCaseIndex(previous: Uint8Array | undefined, fresh: Uint8Array, files: CaseRunFiles, edit?: EditOf): CaseLayers {
  const layer = native()?.layerCaseIndex;
  if (layer === undefined) throw new Error(`the case layering requires the Sense native addon: ${whyAbsent('layerCaseIndex')}`);
  const { merged, cases, last, announced, before, beforeModules, unlined } = layer(previous, fresh, files, edit === undefined ? undefined : (file) => nativeEdit(edit(file)));
  return {
    merged,
    cases,
    last,
    announced,
    ...(before == null ? {} : { before, beforeModules }),
    ...(unlined.length === 0 ? {} : { unlined }),
  };
}

/**
 * The milestone's case index with the cases of `tests` laid over it from the
 * record's own, and of each file in `partly` only the cases it names, beside
 * the milestone's others. Without either there is nothing this checkout's
 * cases could be laid on, and the record carries none. `edit` gives, of a
 * module, the edit from the text the milestone cut it at to the text this
 * checkout did. `kept` is the ids of the record's own cases it holds, and
 * `laid` the index they were laid from, which names the modules that now stand
 * at this checkout's text; absent when none was.
 */
export function repinnedCases(
  milestone: Uint8Array | undefined,
  own: Uint8Array | undefined,
  tests: ReadonlySet<string>,
  edit?: EditOf,
  partly: ReadonlyMap<string, ReadonlySet<string>> = new Map(),
): { readonly merged: Uint8Array | undefined; readonly kept: readonly string[]; readonly laid?: Uint8Array } {
  const opened = own === undefined ? undefined : openSetExecutionIndex(own);
  if (own === undefined || opened === undefined || tests.size + partly.size === 0) return { merged: milestone, kept: [] };
  const index = decodeSetExecutionIndex(own);
  // Crossings name a case by its position, so the kept cases are renumbered.
  const at = new Map<number, number>();
  const cases = index.tests.filter((test, position) => {
    if (!tests.has(test.file) && partly.get(test.file)?.has(test.id) !== true) return false;
    at.set(position, at.size);
    return true;
  });
  // A module no kept case entered keeps the milestone's layout of it. One that
  // is kept keeps its regions in place, so the owners it recorded still hold;
  // they are carried by place, as two cuts of one file can stand side by side.
  const kept = index.modules.flatMap((module, place) => {
    const blocks = module.blocks.map((block) => ({
      ...block,
      crossings: block.crossings.flatMap((crossing) => {
        const test = at.get(crossing.test);
        return test === undefined ? [] : [{ ...crossing, test }];
      }),
    }));
    return blocks.some((block) => block.crossings.length > 0) ? [{ module: { ...module, blocks }, owner: opened.modules[place]?.owner, place }] : [];
  });
  // A kept case's lines and visits name its modules by place, so they follow the kept modules.
  const columns = openSetColumns(own);
  const moved = new Map(kept.map(({ place }, to) => [place, to]));
  const follow = (held: CaseLines): CaseLines => movedLines(held, (place) => moved.get(place));
  const lines = [...at.keys()].map((position) => {
    const held = linesOf(columns?.testLines, position);
    return held && follow(held);
  });
  const visits = [...at.keys()].map((position) => {
    const held = visitsOf(columns?.testVisits, position);
    return held && { ...held, on: follow(held.on) };
  });
  const fresh = encodeAsSetExecutionIndex({ tests: cases, modules: kept.map(({ module }) => module) }, kept.map(({ owner }) => owner), { lines, visits });
  const files = [...tests];
  const { merged, last } = layerCaseIndex(milestone, fresh, { ran: [...files, ...partly.keys()], finished: files, before: false }, edit);
  return { merged, kept: last, laid: fresh };
}

/** The run a lay names last, and the last-run section and the before layer the record held of the runs before it. */
export interface CaseRunGiven extends Omit<NativeCaseRunGiven, 'texts'> {
  /** The text the snapshot names each module of the record's index at, by file. */
  readonly texts?: ReadonlyMap<string, string> | undefined;
}

/** One run laid by {@link layCaseRun}: the index, and the sections laid with it. */
export interface CaseRunLaid {
  readonly merged: Buffer;
  /** The id of every case `merged` holds, in its order. */
  readonly cases: readonly string[];
  /** The cases the run recorded whose files it announced. */
  readonly announced: readonly string[];
  /** The last-run section, naming its cases by row of `merged`. */
  readonly last: Buffer;
  /** The before layer; absent when the record has none. */
  readonly before?: Buffer;
  /** Absent when it holds none. */
  readonly readings?: Buffer;
}

/**
 * {@link layerCaseIndex} with the last-run section, the before layer and the
 * readings laid beside it, as one native job run off the JavaScript thread, so a caller that starts it early overlaps it with its own
 * work. `edits` holds, for each module the run recorded from another text than
 * the index names it at, the edit between the two, `undefined` where one text
 * could not be had, and the error reading it failed with, raised only if the
 * layer asks for that module; a module in `files.sameText` is no edit, and any other is
 * read as changed whole. `kept` is the readings section the record held, and
 * `inputs` what each test file the run recorded ran over.
 */
export async function layCaseRun(
  previous: Uint8Array | undefined,
  fresh: Uint8Array,
  files: CaseRunFiles,
  { texts, ...named }: CaseRunGiven,
  edits: ReadonlyMap<string, Edit | undefined | Error>,
  kept: Uint8Array | undefined,
  inputs?: ReadonlyMap<string, string>,
  attempts?: Uint8Array,
): Promise<CaseRunLaid> {
  const lay = native()?.layCaseRun;
  if (lay === undefined) throw new Error(`the case layering requires the Sense native addon: ${whyAbsent('layCaseRun')}`);
  const given = Array.from(edits, ([file, edit]) => edit instanceof Error ? { file, error: edit.message } : { file, edit: nativeEdit(edit) });
  const { before, readings, ...laid } = await lay(previous, fresh, files, { ...named, ...(texts === undefined ? {} : { texts: [...texts] }) }, given, kept, inputs === undefined ? undefined : [...inputs], attempts);
  return { ...laid, ...(before == null ? {} : { before }), ...(readings == null ? {} : { readings }) };
}

/** `edit`'s answer, as the addon reads it. */
export function nativeEdit(found: Edit | undefined): NativeCaseEdit | undefined {
  return found === undefined ? undefined : found.reading === undefined ? { hunks: found.hunks } : { hunks: found.hunks, reading: found.reading };
}

/** The index `bytes` holds, opened at its sets; `undefined` when there is none, or none this build can lay over. */
export function openPrevious(bytes: Uint8Array | undefined): OpenedSetExecutionIndex | undefined {
  if (bytes === undefined) return undefined;
  try {
    return openSetExecutionIndex(bytes);
  } catch {
    return undefined;
  }
}
