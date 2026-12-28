import { readFile } from 'node:fs/promises';
import { native, nativeRefusal } from '../addon.js';
import { digestString } from '../digest.js';
import { instrumentModeOf } from '../instrument/index.js';
import { probesRegions } from '../instrument/identity.js';
import type { Bytes } from './columns.js';
import { encodeTestCoverage, type RunCoverage } from './format.js';
import { openTestCoverage } from './format-view.js';
import { carriedSources } from './carried-sources.js';
import { sourceCut } from './coverage-rows.js';
import { editReadings, type EditReadings } from './edit-readings.js';
import { landedNames, textsApart, type LandedTree } from './landed-tree.js';
import type { CoverageModule, TestCoverage } from './coverage.js';

/**
 * The record `current` laid over the record `previous`, both as bytes, column to
 * column in the addon: the one lay a runner's teardown and a landing go through.
 * A `previous` that measured nothing leaves `current` as it is; one this build
 * cannot read, or under other probes, is refused with the reason, and the caller
 * names the file. `cases` is the run's case index, where `current` carries none:
 * it says which part of a file's held time an incomplete run replaces. `drop`
 * is the tests of `previous` that leave it with everything they entered.
 */
export function layRecord(
  previous: Uint8Array,
  current: Uint8Array,
  options: { readonly recut?: Buffer; readonly readings?: EditReadings; readonly cases?: Uint8Array; readonly drop?: readonly string[] } = {},
): Buffer {
  const lay = native()?.layRecords;
  if (lay === undefined) {
    throw new Error(`laying a run over a record requires the Sense native addon: ${nativeRefusal() ?? 'the loaded addon has no `layRecords`'}`);
  }
  const bytes = (record: Uint8Array): Buffer => Buffer.from(record.buffer, record.byteOffset, record.byteLength);
  return lay(bytes(previous), bytes(current), {
    ...(options.recut === undefined ? {} : { recut: options.recut }),
    ...(options.readings === undefined ? {} : { readings: Object.fromEntries(options.readings) }),
    ...(options.cases === undefined ? {} : { cases: bytes(options.cases) }),
    ...(options.drop === undefined ? {} : { drop: [...options.drop] }),
  }) ?? bytes(current);
}

/**
 * The probes the record `previous` was written under, when a run under the
 * probes `run` cannot be laid over it: the probe check {@link layRecord} makes,
 * asked before anything is laid, so a caller deciding whether a record can be
 * a run's base passes it over instead of laying a base every run refuses.
 *
 * Nothing when the record was written under `run`, or when the run lays no
 * coverage and passes no probes. Nothing, too, for a record this build cannot
 * read: that refusal is the caller's own, on its own terms.
 */
export function foreignProbes(previous: Uint8Array | Bytes, run: string | undefined): string | undefined {
  if (run === undefined) return undefined;
  let written: string;
  try {
    written = openTestCoverage(previous).instrumentation;
  } catch {
    return undefined;
  }
  return written === run ? undefined : written;
}

/**
 * `current` laid over the record `previous`, as the bytes to put back
 * ({@link layRecord}); `current` itself over nothing.
 *
 * `onDisk` is the text each carried module has now where it moved
 * (`carriedSources`); those modules are cut again in it here, under the
 * snapshot's own recipe, and the lay carries their crossings onto the fresh
 * regions. `readings` says what each edit reached ({@link editReadings}).
 * `names` is git's name for each re-cut text ({@link landedNames}), `cases` the case index `current` recorded, when it kept one, and `drop` the
 * tests that leave the record.
 */
export function layCoverage(
  previous: Uint8Array | undefined,
  current: RunCoverage,
  onDisk: ReadonlyMap<string, string> = new Map(),
  readings?: EditReadings,
  names: ReadonlyMap<string, string> = new Map(),
  { cases, drop }: { readonly cases?: Uint8Array | undefined; readonly drop?: readonly string[] | undefined } = {},
): Buffer {
  const encoded = encodeTestCoverage(current);
  if (previous === undefined) return encoded;
  return layRecord(previous, encoded, {
    ...(onDisk.size === 0 ? {} : { recut: cutRecord(current.instrumentation, onDisk, names) }),
    ...(readings === undefined ? {} : { readings }),
    ...(cases === undefined ? {} : { cases }),
    ...(drop === undefined ? {} : { drop }),
  });
}

/**
 * Each module of `onDisk` cut in the text it has now, as a record under the
 * probes `instrumentation` with no tests: a module whose text does not cut, or
 * under a recipe this build does not know or one that cuts nothing (`loads`), is one held not instrumented.
 * Each is named by `names`, git's name for its text, where that holds one.
 */
export function cutRecord(instrumentation: string, onDisk: ReadonlyMap<string, string>, names: ReadonlyMap<string, string> = new Map()): Buffer {
  const mode = instrumentModeOf(instrumentation);
  const modules = [...onDisk].map(([file, text]): CoverageModule => {
    const fresh = mode === undefined || !probesRegions(mode) ? undefined : sourceCut(text, file, mode);
    const name = names.get(file);
    const named = name === undefined ? {} : { sourceBlob: name };
    return fresh === undefined
      ? { file, sourceDigest: digestString(text), ...named, instrumented: false, blocks: [] }
      : { file, sourceDigest: fresh.sourceDigest, ...named, instrumented: true, blocks: fresh.rows };
  });
  return encodeTestCoverage({ version: 3, instrumentation, tests: [], modules });
}

/**
 * The read-modify-write a run ends with: the index on disk, this run laid over
 * it, and the bytes to put back. A file that is not there is nothing to lay
 * over. One this build cannot read, or one under other probes, fails the run
 * with the reason and the file ({@link layRecord}).
 *
 * A landing at a commit reads the edits since the record's here too
 * ({@link editReadings}), so a comment demotes nobody. One in the local record,
 * which `drop` empties of what moved, reads none.
 */
export async function layeredCoverage(
  file: string,
  current: TestCoverage,
  root: string,
): Promise<Buffer> {
  return layeredOver(file, await recordBytes(file), current, root);
}

/** The bytes of the record at `file`; `undefined` when there is none. */
export async function recordBytes(file: string): Promise<Buffer | undefined> {
  try {
    return await readFile(file);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/**
 * {@link layeredCoverage} over `previous`, the bytes already read off `file`.
 *
 * Every row it writes is named by git's name for the text it was cut from, as
 * `tree`, the checkout the run lands in, holds it ({@link landedNames}): the
 * run's modules, and the carried ones cut again in the text they have now. A
 * recorder names nothing; with no `tree`, nothing is named.
 */
export async function layeredOver(
  file: string,
  previous: Buffer | undefined,
  current: RunCoverage,
  root: string,
  { tree, ...laid }: { readonly tree?: LandedTree | undefined; readonly cases?: Uint8Array | undefined; readonly drop?: readonly string[] | undefined } = {},
): Promise<Buffer> {
  if (previous === undefined) return encodeTestCoverage(named(current, await landedNames(tree, current.modules, new Map())));
  try {
    const onDisk = await carriedSources(root, previous, current, (files) => textsApart(tree, files));
    const names = await landedNames(tree, current.modules, onDisk);
    const run = named(current, names);
    const readings = laid.drop === undefined ? await editReadings(root, previous, run, onDisk) : undefined;
    return layCoverage(previous, run, onDisk, readings, names, laid);
  } catch (error) {
    throw anotherBuilds(file, error);
  }
}

/** `current` with each module named by `names`, git's name for its text, where that holds one. */
function named(current: RunCoverage, names: ReadonlyMap<string, string>): RunCoverage {
  if (names.size === 0) return current;
  return {
    ...current,
    modules: current.modules.map((module) => {
      const name = names.get(module.file);
      return name === undefined ? module : { ...module, sourceBlob: name };
    }),
  };
}

/**
 * The record at `file` refused by a run that would lay over it: one this build
 * cannot read, or a handed-in one under other probes, is another build's, and a
 * run neither replaces it nor drops its evidence. Deleting it is the operator's.
 * A cached record under other probes never comes here: see `prepareRecord`.
 */
export function anotherBuilds(file: string, error: unknown): Error {
  return new Error(
    `this run cannot be laid over the record at ${file}: ${error instanceof Error ? error.message : String(error)}. ` +
      'It was written by another build, so it is left as it was and this run lays nothing over it; deleting it is the operator\'s.',
    { cause: error },
  );
}
