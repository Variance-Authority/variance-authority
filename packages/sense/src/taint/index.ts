/**
 * `@variance-authority/sense/taint` — a second table of imports, joined onto
 * the scan's.
 *
 * The scan writes down what a file's text says it imports. That is true and it
 * is not the whole truth. A test that calls `vi.mock('./api')` imports `./api`
 * by the letter and never runs a line of it; a `jsresource('./panel')` in a
 * Relay component names a module in a notation no parser has heard of and runs
 * every line of it. Both are facts about the file that the file does not state
 * in a form `oxc` returns, and they arrive from somewhere else — a test runner
 * convention, a framework, a person who knows.
 *
 * ## A taint is a parallel table, not a patched record
 *
 * Every taint produces an {@link ImportDiff} per file: specifiers the file does
 * **not** import despite writing them, and specifiers it **does** import
 * without writing them. The scan's records are left as they were read, the
 * parse cache and record cache keep what they held, and the diff is joined on
 * afterwards by file path ({@link taintRecords}). Two consequences follow. A
 * user can ship a taint as a JSON file next to the repository and never touch
 * the scan ({@link taintFile}). And the same records can be viewed under
 * several taints at once, or none, without a second walk — the join is the
 * only thing that changes ([ADR-0041](https://github.com/Variance-Authority/variance-authority/blob/main/docs/context/adr/0041-a-request-is-the-edge-a-binding-is-the-name.md)).
 *
 * ## A plus is an edge, a minus is a node
 *
 * The two halves of a diff land in different places, because they are facts of
 * different shape. An addition is an import the file makes: one more edge on
 * the file's record, resolved the way the scan resolves any other. A removal is
 * not the absence of one edge. `vi.mock('./api')` replaces `api.ts` for the
 * whole of that test's run — for the test, for the component it imports, for
 * anything under it — so it is the module taken out of the graph as seen from
 * that file, at every level. That is a row in {@link Tainted.shadows}, keyed by
 * the file and naming the files it never reaches, and `affectedBy` in
 * `core/relate` consults it: a change affects a file only when some trail
 * from the change arrives without crossing one of its shadows.
 *
 * ## A plus the scan never walked to
 *
 * An addition can name a file outside the scanned directories, and then the
 * graph gains a node nobody read. A node with no edges of its own reads as *a
 * file that imports nothing*, and the truth is *nobody looked* — the absence
 * the graph must never spell as an empty set
 * ([ADR-0002](https://github.com/Variance-Authority/variance-authority/blob/main/docs/context/adr/0002-observation-profiles.md)). So
 * such a file arrives with {@link FileRecord.unknown} set, which is what the
 * scan already does for a file it could not read: the reason is recorded for
 * whoever reports on the scan, the file contributes no edges of its own, and
 * nothing is widened for it. What that file imports is the recorded run's to
 * answer, which sees the module load whatever the scan did not read.
 *
 * The other honest answer — queue the file and read it — is the one this does
 * not take, because it would make the scan's output depend on which taints were
 * applied. The records, the parse cache and the record cache would no longer be
 * the untainted scan, the same records could no longer be viewed under several
 * taints at once, and the file read that way could itself carry a taint naming
 * another unscanned file, so the join would have to run to a fixed point. A
 * caller that wants those files read has a direct way to say so: name their
 * directory in the scan.
 *
 * ## Composition, and whose word it was
 *
 * Under more than one taint the removals are unioned and so are the additions.
 * The two never contend: an edge one taint adds to a file another taint shadows
 * is an edge into a node the file's run never enters, and the shadow holds, the
 * way the mock holds at runtime. The union keeps its sources — a target cut by
 * two taints is credited to both, in {@link Tainted.shadowedBy} — because a run
 * that leaves a test out of a selection owes the operator the name of what cut
 * it, and a hand-written table and a mock reader are answerable in different
 * ways.
 *
 * ## What a second run costs
 *
 * A reader's answer is a pure function of the file's bytes and the reader
 * asking, so {@link TaintOptions.cache} holds it under a digest over both
 * ([`cache.ts`](./cache.ts)). With one, an unchanged file costs two map lookups
 * per reader and is neither opened nor parsed; without one, it is opened once
 * and parsed at most once however many readers ask about it. A reader whose
 * question the scan already answered — the mock reader's — reads the parse the
 * cache holds, and a cold file costs it nothing more than the scan did.
 */

// compass: variance-authority.reach

import { readFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import type { FileRecord } from '@variance-authority/core/relate';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { parseSync, rawTransferSupported, type ParserOptions } from 'oxc-parser';
import type { ParseCache, Parsed } from '../cache.js';
import { DECLARATION } from '../case-insensitive-match.js';
import type { Digest } from '@variance-authority/core/format';
import { keyFor, parseWay } from '../files.js';
import { MODULE_EXTENSIONS } from '../read.js';
import { realPath, resolversFor, type ResolveOptions } from '../resolve.js';
import { withDeclaredTsconfig } from '../typescript.js';
import { rememberDiff, rememberedDiff } from './cache.js';
import { applied, reach, targetFrom, type Said } from './join.js';

/** The tree as it is actually read — by name, one level at a time. */
export interface Node {
  readonly type: string;
  readonly start: number;
  readonly end: number;
  readonly [key: string]: unknown;
}

export { moduleCallsTaint, type ModuleCallsTaintOptions } from './calls.js';
export { mayMock, mockTaint } from './mocks.js';
export { shadowReach, type ShadowReach } from './reach.js';

/** What one file imports beyond, or short of, what its text says. */
export interface ImportDiff {
  /** Specifiers the file writes and never reaches, at any depth of its run. */
  readonly minus?: readonly string[];
  /** Specifiers the file imports and does not write, exactly as it would have written them. */
  readonly plus?: readonly string[];
}

/** One file, handed to a taint that reads files. */
export interface TaintSubject {
  /** Repository-relative. */
  readonly file: string;
  readonly source: string;
  /** The parsed tree, produced on first call and kept. */
  program(): Node;
}

/**
 * One source of import diffs.
 *
 * A static table, a reader over the file's text, or both. A reader is asked
 * about every module file under `files`, and about every module file when
 * `files` is absent — which means opening each one, so a reader that only ever
 * finds something in test files should say so.
 */
export interface Taint {
  /** For the report, and for the cache key. Two taints with one name are one taint twice. */
  readonly name: string;
  /** Diffs by repository-relative file path. */
  readonly diffs?: ReadonlyMap<string, ImportDiff>;
  /** Which files `read` is asked about. Every module file when absent. */
  readonly files?: (file: string) => boolean;
  /** A diff read off the file itself. */
  readonly read?: (subject: TaintSubject) => ImportDiff | undefined;
  /**
   * The same diff, answered from what the scan's parse of these bytes carries.
   * When the cache holds that parse, the file is not opened and `read` is not
   * asked; without one, `read` is.
   */
  readonly parsed?: (parsed: Parsed) => ImportDiff | undefined;
}

export interface TaintOptions extends ResolveOptions {
  /** Repository root. Every path in the records is relative to it. */
  readonly root: string;

  /**
   * Where readers' answers are remembered, by file digest and taint name.
   *
   * The scan's parse cache serves, and sharing it is the point: one store, one
   * save, one pruning rule. A file whose record carries no digest names no
   * bytes and is read every time.
   */
  readonly cache?: ParseCache;
}

/** The records with the additions joined on, and the tables beside them. */
export interface Tainted {
  /**
   * One per input, in order; a record no taint adds to is the same object.
   *
   * After them, one record per file an addition reached that the scan never
   * walked to, each carrying `unknown` rather than an empty edge list.
   */
  readonly records: readonly FileRecord[];
  /**
   * Per file, the resolved files its run never reaches. The table `affectedBy`
   * takes as `shadows`. A removal that resolves to nothing names no node and
   * cuts nothing.
   */
  readonly shadows: ReadonlyMap<string, readonly string[]>;
  /** Per file, the resolved files its additions reached. For the audit and the report. */
  readonly additions: ReadonlyMap<string, readonly string[]>;
  /** Per file, per shadowed file, the taints that said so. Sorted, and unioned over taints. */
  readonly shadowedBy: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>;
  /** Per file, per added file, the taints that said so. */
  readonly addedBy: ReadonlyMap<string, ReadonlyMap<string, readonly string[]>>;
}

/** The table a JSON taint file holds: a diff per file, `-` and `+` as keys. */
export type TaintTable = Readonly<
  Record<string, { readonly '-'?: readonly string[]; readonly '+'?: readonly string[] }>
>;

const TRANSFER = { experimentalRawTransfer: rawTransferSupported() } as ParserOptions;

/**
 * The records with every taint's additions joined on, and the shadows beside.
 *
 * Records come back in the order they arrived, one per input, and a record no
 * taint adds to is the same object. An added specifier that resolves to
 * nothing lands where the scan would have put it — `unresolved`, and `unknown`
 * when it is relative, because a taint that names a path inside the repository
 * and misses is the same hole a file naming one is. One that resolves to a file
 * the scan never walked to brings that file with it, `unknown` and edgeless.
 *
 * With existing records and no native addon, a package entry that resolves
 * directly to an implementation can still add or shadow that file. If ordinary
 * resolution selects a TypeScript declaration or needs a root-condition retry,
 * an addition stays `unresolved` and a removal creates no shadow. The addon
 * can follow those package entries to an implementation.
 */
export async function taintRecords(
  records: readonly FileRecord[],
  taints: readonly Taint[],
  options: TaintOptions,
): Promise<Tainted> {
  const shadows = new Map<string, readonly string[]>();
  const additions = new Map<string, readonly string[]>();
  const shadowedBy = new Map<string, ReadonlyMap<string, readonly string[]>>();
  const addedBy = new Map<string, ReadonlyMap<string, readonly string[]>>();
  if (taints.length === 0) return { records, shadows, additions, shadowedBy, addedBy };

  const root = realPath(resolve(options.root));
  const resolvers = resolversFor(withDeclaredTsconfig(root, options));
  // A landing under `build/` needs the listing's word
  // ([`repo-path.ts`](../repo-path.ts)), and the records carry it: every file
  // the scan read or resolved an edge to is one the listing held.
  // FIXME: a tracked `build/` file no record names resolves to nothing, where
  // any other file outside the scanned directories arrives `unknown`.
  resolvers.listed = new Set(records.flatMap((record) => [record.file, ...(record.edges ?? []).map((edge) => edge.to)]));
  const readers = taints.filter((taint) => taint.read !== undefined);
  const scanned = new Set(records.map((record) => record.file));
  const unwalked = new Set<string>();
  const joined: FileRecord[] = [];

  for (const record of records) {
    const said = await saidOf(record, root, taints, readers, options.cache);
    if (said === undefined) {
      joined.push(record);
      continue;
    }
    const target = targetFrom(record.file, root, resolvers);
    const cut = reach(said.minus, target);
    if (cut.targets.length > 0) {
      shadows.set(record.file, cut.targets);
      shadowedBy.set(record.file, cut.by);
    }
    if (said.plus.size === 0) {
      joined.push(record);
      continue;
    }
    const added = reach(said.plus, target);
    joined.push(applied(record, added));
    if (added.targets.length > 0) {
      additions.set(record.file, added.targets);
      addedBy.set(record.file, added.by);
      for (const to of added.targets) if (!scanned.has(to)) unwalked.add(to);
    }
  }

  for (const file of [...unwalked].sort(codeUnitOrder)) {
    joined.push({
      file,
      unknown: `${file} is named by a taint addition and is outside the scanned directories: nothing read it, so its own imports are unknown`,
    });
  }

  return { records: joined, shadows, additions, shadowedBy, addedBy };
}

/** A taint from a table already in memory. */
export function taintTable(name: string, table: TaintTable): Taint {
  const diffs = new Map<string, ImportDiff>();
  for (const [file, row] of Object.entries(table)) {
    diffs.set(file, {
      ...(row['-'] === undefined ? {} : { minus: row['-'] }),
      ...(row['+'] === undefined ? {} : { plus: row['+'] }),
    });
  }

  return { name, diffs };
}

/**
 * A taint from a JSON file: `{ "src/a.test.ts": { "-": ["./b"], "+": ["./c"] } }`.
 *
 * Named after the file, so a report that says which taint cut an edge names
 * something a person can open. A file that is not there or not that shape is
 * an error and not an empty taint: a taint the user pointed at and that
 * contributed nothing would be a silent return to the untainted graph.
 */
export async function taintFile(path: string): Promise<Taint> {
  const text = await readFile(path, 'utf8');
  const parsed: unknown = JSON.parse(text);
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error(`${path} is not a taint table: expected an object keyed by file path`);
  }

  return taintTable(path, parsed as TaintTable);
}

/** Every specifier every taint named for one file, each with the taints that named it. */
interface Sides {
  readonly minus: Said;
  readonly plus: Said;
}

async function saidOf(
  record: FileRecord,
  root: string,
  taints: readonly Taint[],
  readers: readonly Taint[],
  cache: ParseCache | undefined,
): Promise<Sides | undefined> {
  const file = record.file;
  if (DECLARATION.test(file)) return undefined;
  let hasStatic = false;
  for (const taint of taints) {
    if (taint.diffs?.has(file) === true) {
      hasStatic = true;
      break;
    }
  }

  let asked: Taint[] | undefined;
  for (const taint of readers) {
    // Ask the cheap, caller-supplied candidate test before computing an
    // extension. A sparse reader should cost one Set lookup on the files it
    // rejects, not path parsing and an empty array allocation as well.
    if (taint.files !== undefined && !taint.files(file)) continue;
    if (!MODULE_EXTENSIONS.includes(extname(file))) continue;
    (asked ??= []).push(taint);
  }

  // The common case on a large repository. Do not allocate the two result maps
  // for a file no table and no reader names.
  if (!hasStatic && asked === undefined) return undefined;

  const minus = new Map<string, Set<string>>();
  const plus = new Map<string, Set<string>>();

  const fold = (name: string, diff: ImportDiff | undefined): void => {
    for (const value of diff?.minus ?? []) add(minus, value, name);
    for (const value of diff?.plus ?? []) add(plus, value, name);
  };

  for (const taint of taints) fold(taint.name, taint.diffs?.get(file));

  if (asked !== undefined) await readEach(asked, record, root, cache, fold);

  return minus.size === 0 && plus.size === 0 ? undefined : { minus, plus };
}

/**
 * Every reader asked about one file, over one read and at most one parse.
 *
 * A reader the scan's parse answers is not asked, nor is one whose answer is
 * already in the cache, and a file whose readers are all answered is not opened
 * — which is the whole saving, because opening is what a scan of ten thousand
 * files was arranged to avoid.
 */
async function readEach(
  asked: readonly Taint[],
  record: FileRecord,
  root: string,
  cache: ParseCache | undefined,
  fold: (name: string, diff: ImportDiff | undefined) => void,
): Promise<void> {
  const digest: Digest | undefined = record.digest;
  const pending: Taint[] = [];
  const parsed = digest === undefined ? undefined : cache?.get(keyFor(digest, parseWay(record.file)));

  for (const taint of asked) {
    if (parsed !== undefined && taint.parsed !== undefined) {
      fold(taint.name, taint.parsed(parsed));
      continue;
    }
    const remembered = rememberedDiff(cache, digest, taint.name);
    if (remembered === undefined) pending.push(taint);
    else fold(taint.name, remembered);
  }
  if (pending.length === 0) return;

  const subject = await subjectFor(record.file, root);
  if (subject === undefined) return;
  for (const taint of pending) {
    const diff = taint.read!(subject);
    rememberDiff(cache, digest, taint.name, diff);
    fold(taint.name, diff);
  }
}

/** The file opened once and parsed at most once, or nothing when it cannot be opened. */
async function subjectFor(file: string, root: string): Promise<TaintSubject | undefined> {
  let source: string;
  try {
    source = await readFile(join(root, file), 'utf8');
  } catch {
    // The scan already said this file is `unknown`; a taint has nothing to add.
    return undefined;
  }

  let tree: Node | undefined;
  return {
    file,
    source,
    program: () => {
      tree ??= parseSync(file, source, TRANSFER).program as unknown as Node;
      return tree;
    },
  };
}

function add(into: Map<string, Set<string>>, value: string, name: string): void {
  const held = into.get(value) ?? new Set<string>();
  held.add(name);
  into.set(value, held);
}
