/**
 * A story on disk: the regions one case visited, in the order it visited them.
 *
 * Nothing selects on one or folds it into a record: it is read back only to be
 * drawn or compared. `decode.ts` reads it, through the addon, and says what its
 * bytes are.
 *
 * CommonJS so the collectors can require it from inside a runner's sandbox,
 * for the reason `journal-format.cts` is.
 */

import type crypto = require('node:crypto');
import type fs = require('node:fs');
import type path = require('node:path');
import caseOwner = require('../test-selection/case-owner.cjs');
import storyBytes = require('./story-bytes.cjs');
import type storyTap = require('../instrument/story-tap.cjs');

// Builtins are required where a file is named, read or written: a live head
// only encodes, and an ES module bundle of it can require no builtin.
const builtins = (): { crypto: typeof crypto; fs: typeof fs; path: typeof path } => ({
  crypto: require('node:crypto'), fs: require('node:fs'), path: require('node:path'),
});

type Tape = ReturnType<ReturnType<typeof storyTap.createTap>['take']>;

const { EVALUATING, rowAt } = storyBytes;

/**
 * How many readings of one case a directory keeps; writing another removes the
 * oldest. Two sets of readings say which differences come back every time and
 * which move between runs.
 */
const READINGS = 16;

/** The one case a story is of, as the start of every reading's file name. */
function caseStem(file: string, name: string, project?: string): string {
  const named = project === undefined ? `${file}\u0000${name}` : `${file}\u0000${name}\u0000${project}`;
  const { crypto } = builtins();
  return crypto.createHash('sha256').update(named).digest('hex').slice(0, 32);
}

/**
 * A reading's file name, `<stem>.<written>-<pid>-<n>[~<cycle>][.<label>].story`.
 */
interface ReadingName {
  readonly stem: string;
  /** Milliseconds since the epoch; absent on a story written before readings were kept. */
  readonly written?: number;
  readonly label?: string;
  readonly storyRun?: string;
  /** The process that wrote it, its id and its cycle, and how many readings that process wrote before it. */
  readonly process?: string;
  readonly place?: number;
}

/** A reading's file name read back, or `undefined` for a name no writer gives. */
function readingOf(fileName: string): ReadingName | undefined {
  const parts = fileName.split('.');
  if (parts.at(-1) !== 'story' || !/^[0-9a-f]{32}$/u.test(parts[0]!)) return undefined;
  if (parts.length === 2) return { stem: parts[0]! };
  const [stamp, storyRun] = parts[1]!.split('~');
  const written = Number(stamp!.split('-')[0]);
  if (!Number.isFinite(written) || parts.length > 4) return undefined;
  const [, pid, place] = stamp!.split('-');
  const ran = pid !== undefined && place !== undefined && /^\d+$/u.test(place) ? { process: `${pid}~${storyRun ?? ''}`, place: Number(place) } : {};
  return { stem: parts[0]!, written, ...(parts.length === 4 ? { label: parts[2]! } : {}), ...(storyRun ? { storyRun } : {}), ...ran };
}

interface ReadingFile {
  readonly name: string;
  readonly reading: ReadingName;
}

/** Readings grouped by their exact case stem. A writer asks for its own case alone. */
function readingGroups(names: readonly string[], stem?: string): ReadonlyMap<string, ReadingFile[]> {
  const groups = new Map<string, ReadingFile[]>();
  for (const name of names) {
    if (stem !== undefined && !name.startsWith(stem)) continue;
    const reading = readingOf(name);
    if (reading === undefined) continue;
    const group = groups.get(reading.stem);
    const file = { name, reading };
    if (group === undefined) groups.set(reading.stem, [file]);
    else group.push(file);
  }
  return groups;
}

/**
 * The label a run asked for, from `VARIANCE_AUTHORITY_STORY`: any value but `1`,
 * spelled so it survives a file name. `1`, or a value with no letter or digit
 * in it, gives no label.
 */
function labelOf(asked: string | undefined): string | undefined {
  if (asked === undefined || asked === '1') return undefined;
  const label = asked.replace(/[^A-Za-z0-9_-]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 40);
  return label === '' ? undefined : label;
}

/**
 * The story of the case keyed `key` on `tape`.
 *
 * A case that visited no instrumented region still has a story, and it is an
 * empty one: the case ran under the flag and reached nothing the run records.
 * Writing nothing would read the same as a run without the flag. What came
 * before such a case is not told, because a case with no visit has no place on
 * the tape to begin.
 */
function encodeStory(tape: Tape, key: string, stopped?: boolean, page: Parameters<typeof storyBytes.storyBytes>[5] = {}): Buffer {
  const bytes = storyBytes.storyBytes(tape, key, caseOwner.unpackCase(key), (text) => Buffer.from(text, 'utf8'), stopped, page);
  return Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

/**
 * What a collector hands a story to: a reading per run of a case in
 * `directory`, the last {@link READINGS} kept.
 *
 * @param label What the run called its readings, as `VARIANCE_AUTHORITY_STORY`
 * says it in the realm the case runs in.
 * @param storyRun The cycle the collector opened in, when the recording names one.
 */
function storyWriter(
  directory: string,
  label: string | undefined = labelOf(process.env.VARIANCE_AUTHORITY_STORY),
  storyRun?: string,
): (key: string, bytes: Uint8Array) => void {
  const { fs, path } = builtins();
  let written = 0;
  return (key, bytes) => {
    const { file, name, project } = caseOwner.unpackCase(key);
    const stem = caseStem(file, name, project);
    fs.mkdirSync(directory, { recursive: true });
    written += 1;
    const reading = `${stem}.${Date.now()}-${process.pid}-${written}${storyRun === undefined ? '' : `~${storyRun}`}${label === undefined ? '' : `.${label}`}.story`;
    fs.writeFileSync(path.join(directory, reading), bytes);
    const kept = readingGroups(fs.readdirSync(directory), stem).get(stem);
    if (kept === undefined || kept.length <= READINGS) return;
    // FIXME: a copy of core's `codeUnitOrder`, reversed. Jest's sandbox loads
    // this file untransformed, and core's `./segment` has no CommonJS build to
    // require; once it has one, the tie is `codeUnitOrder(right.name, left.name)`.
    kept.sort((left, right) => (right.reading.written ?? 0) - (left.reading.written ?? 0) || (left.name < right.name ? 1 : -1));
    for (let at = READINGS; at < kept.length; at += 1) fs.rmSync(path.join(directory, kept[at]!.name), { force: true });
  };
}

export = { caseStem, readingOf, readingGroups, labelOf, storyWriter, encodeStory, rowAt, EVALUATING, READINGS };
