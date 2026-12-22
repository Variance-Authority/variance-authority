// compass: variance-authority.reach
/**
 * What `protectionOf` reads and breaks: the regions a recorded test entered,
 * the file cut as the recording's probes cut it, the region broken in the
 * extreme, and how a run's own record has a test end.
 */

import { readFile, realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { instrumentModeOf } from '../instrument/identity.js';
import type { Block } from '../instrument/index.js';
import type { WalkMode } from '../instrument/spliced.js';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { eachTestRan } from '../journeys.js';
import type { NativeJourneyCase, NativeRanModule, NativeRanRegion, NativeTestRan } from '../native-journeys.js';
import { failedCase } from '../recorded-attempts.js';
import { keptAttemptsOf } from '../test-selection/attempts-kept.js';
import { caseSectionsAt } from '../test-selection/case-record.js';
import { sourceCut } from '../test-selection/coverage-rows.js';
import { regionKey } from '../test-selection/region-key.js';
import { askCoverageFile } from '../test-selection/coverage-file.js';
import { decodeExecutionTests } from '../test-selection/execution-format.js';
import { BLOCK_KINDS } from '../test-selection/format-layout.js';
import type { TestCoverageView } from '../test-selection/format-view.js';
import type { CoverageBlock } from '../test-selection/coverage.js';
import type { ExecutionTest } from '../test-selection/reverse.js';
import { findModules, findString } from '../test-selection/lookup.js';
import { breakText, type RegionOperator } from './break-text.js';
import type { RunEnd } from './extreme-policy.js';
import { overOwnText, type Served } from './settled.js';

/** One region the asked test entered. */
export interface ExtremeRegion {
  readonly file: string;
  readonly kind: string;
  /** Where the region stands in the file now when it was broken, and where the record places it when it was not. */
  readonly line: number;
  readonly end: number;
  readonly function?: string;
  /** How many other tests entered it. */
  readonly others: number;
}

/** Why an ask could not answer. */
export interface ExtremeRefusal {
  readonly refused: string;
  readonly unread?: readonly string[];
}

/** Attach the planning diagnostics to a refusal of the ask. */
export function refusalFor(unread: readonly string[]): (refused: string) => ExtremeRefusal {
  return (refused) => ({ refused, ...(unread.length === 0 ? {} : { unread }) });
}

/** A region as its recording names it: the probes it was cut by, and the identity of the block it was entered as. */
export interface Asked {
  readonly region: ExtremeRegion;
  /** What makes it one region however many tests entered it: its probes, its file, and its identity, or its kind and lines when it has none. */
  readonly key: string;
  readonly mode: WalkMode | undefined;
  /** The recorded block's {@link regionKey} and digest; undefined when the recording holds no one block at the region's lines. */
  readonly identity: { readonly key: string; readonly digest: string } | undefined;
}

/** What a run was served broken: the files the ask breaks, and the one region this run broke, where it broke one. */
interface Broke {
  /** Every file the ask breaks, from the checkout's root: another run at once may have broken any of them. */
  readonly files: ReadonlySet<string>;
  /** Whether the run went with no other beside it. */
  readonly alone: boolean;
  /** `apart` holds the digests of the other regions of the file that carry the region's key, which are not it. */
  readonly region?: { readonly module: string; readonly key: string; readonly apart: ReadonlySet<string> };
}

/**
 * How one run's own record, kept in `cacheRoot`, has the asked test end, and,
 * of a run on `broke`, whether the test entered the region and whether it ran
 * over the run's own text. `stopped` is
 * whether its runner failed the test, or its body stopped where the run kept no
 * attempts: of every case of that name, two in the file or one in two projects,
 * failed when one is known to have. It is undefined when the run recorded no
 * such test or fewer than `cases` of it, its record does not read, or it does
 * not say of one of them; `last` is the last attempt of one that failed.
 */
export function judgedBy(root: string, file: string, asked: NativeJourneyCase, cacheRoot: string, cases = 1, broke?: Broke): RunEnd {
  try {
    const ends: (boolean | undefined)[] = [];
    const bodies: (boolean | undefined)[] = [];
    let held = 0;
    const texts: Served[] = [];
    let last: RunEnd['last'];
    for (const { ran, recording } of replayRecords(root, file, asked, cacheRoot)) {
      const { index, attempts } = caseSectionsAt(recording, ['index', 'attempts']);
      const named = casesNamed(index, asked);
      const tried = keptAttemptsOf(attempts, index, named.map(({ id }) => id));
      for (const own of named) {
        const attempt = tried?.filter((each) => each.case === own.id).at(-1);
        // The runner's word decides where the record keeps it: a runner fails a test whose body ran to its end, on a snapshot or in a hook after it, and passes one expected to fail whose body threw. The index says only how the body ended.
        // The last attempt is how a retried test ended; a Vitest test failed by an earlier repeat alone reads as passed.
        // A case without an attempt in a run that kept them is one its runner's report did not answer for, as it cannot for two of one name, so a body that ended says nothing of how it was judged. Two projects without names share one such row, so it stands for two: a run where one of them never started has an attempt, and one case.
        held += tried !== undefined && attempt === undefined ? 2 : 1;
        const fails = failedCase(attempt, tried !== undefined, own.stopped);
        ends.push(fails);
        bodies.push(own.stopped);
        // How it stopped is read from a case that says it stopped.
        if (fails === true) last = attempt ?? last;
      }
      if (broke === undefined) continue;
      askCoverageFile(recording, (coverage) => void texts.push(servedIn(coverage, ran.modules, broke)));
    }
    // What every case says: yes when one is known to, and no only when each is known not to.
    const any = (said: readonly (boolean | undefined)[]): boolean | undefined => said.includes(true) || (held < cases || said.includes(undefined) ? undefined : false);
    const stopped = any(ends);
    const saw = (how: keyof Served): boolean => texts.some((each) => each[how]);
    const served = { own: saw('own'), other: saw('other'), ran: saw('ran'), entered: saw('entered'), touched: saw('touched') };
    // With nothing broken every text is the same one.
    const over = broke === undefined || overOwnText(served, stopped, broke.alone);
    return { stopped, threw: any(bodies), cases: held, entered: served.entered, over, asked: file, ...(last === undefined ? {} : { last }) };
  } catch {
    // A record that does not read says nothing of how the test ended.
    return { stopped: undefined, entered: false, over: false };
  }
}

/** A record holds a module it was served over another text by a row without probes, since the probes that ran name a text the run cannot read. */
function servedIn(coverage: TestCoverageView, modules: readonly NativeRanModule[], { files, region }: Broke): Served {
  const probed = (file: string, as: 0 | 1): boolean => findModules(coverage, file).some((row) => coverage.moduleInstrumented.at(row) === as);
  const broken = region === undefined ? files : new Set([region.module]);
  const entered = identified(coverage, modules.filter(({ file }) => broken.has(file))).flatMap(({ regions }) => regions.filter(({ region: each }) => each.entered));
  // Emptying a region keeps its row and key and changes its digest, so the key and a digest no other region of that key holds say it is the one.
  const isBroken = (key: string, digest: string): boolean => key === region?.key && !region.apart.has(digest);
  return {
    own: [...broken].some((file) => probed(file, 1)),
    other: [...files].some((file) => probed(file, 0)),
    entered: entered.some(({ identity }) => identity !== undefined && isBroken(identity.key, identity.digest)),
    touched: entered.length > 0,
    // By any test of the file, or as it loaded: a hook or a load may run the region that stops the test. A run that broke no one region stops wherever it threw.
    ran: region === undefined || recordedBlocks(coverage, region.module).some((block) => {
      const { key, digest } = blockIdentity(coverage, block);
      return isBroken(key, digest) && [coverage.blockSet.at(block), coverage.blockLoadedSet.at(block)].some((set) => coverage.crossings.members(set).length > 0);
    }),
  };
}

/** Every case of a record's index that is called what the asked test is, in its file. */
function casesNamed(index: Uint8Array | undefined, asked: NativeJourneyCase): readonly ExecutionTest[] {
  return index === undefined ? [] : decodeExecutionTests(index).filter(({ file, name }) => file === asked.file && name === asked.name);
}

/** One module a test's run loaded, as the run's record holds it: the digest of the text its probes cut, absent when its rows name more than one, the probes, and the identity of each source region the test may have read there — every one but those only other tests entered — absent when the probes cut none. */
export type ModuleRead = {
  readonly module: string;
  /** Each text the run's record holds the module by; the module holds by its text only when the checkout's is the one. */
  readonly digests: readonly string[];
} & (
  | { readonly mode?: never; readonly regions?: never }
  | { readonly mode: WalkMode; readonly regions: readonly NonNullable<Asked['identity']>[] }
);

interface RecordedCase {
  readonly id: string;
  readonly suite?: string;
}

/** What a test read in one run, as the run's record says: each file it ran under by the digest of the text it ran over — its own file, what it declared, and each module it loaded that carried no probes — and each module with probes the run loaded. */
export interface TestRead {
  /** The case whose replay supplied the reads, when one case in one suite ran. */
  readonly case?: RecordedCase;
  readonly preconditions: readonly { readonly name: string; readonly digest: string }[];
  readonly modules: readonly ModuleRead[];
}

/** What one run's own record, kept in `cacheRoot`, says the asked test read: every region of what its file loaded when `several` cases hold its name, since the record gives what one of them entered. Undefined when the run recorded no such test, or its file's run did not finish, which proves none of what it ran over. */
export function readBy(root: string, file: string, asked: NativeJourneyCase, cacheRoot: string, several = false): TestRead | undefined {
  const preconditions: TestRead['preconditions'][number][] = [];
  const modules: ModuleRead[] = [];
  let count = 0;
  let whole = true;
  let identity: RecordedCase | undefined;
  for (const { ran, recording, suite } of replayRecords(root, file, asked, cacheRoot)) {
    count += 1;
    identity = { id: ran.test!.id, ...(suite === undefined ? {} : { suite }) };
    const one = askCoverageFile(recording, (coverage) => readIn(coverage, several ? { ...ran, modules: [] } : ran, asked.file));
    if (one === undefined) whole = false;
    else {
      preconditions.push(...one.preconditions);
      modules.push(...one.modules);
    }
  }
  return count > 0 && whole ? { preconditions, modules, ...(count === 1 && !several && identity !== undefined ? { case: identity } : {}) } : undefined;
}

/** The exact case in each readable suite of one replay. A case-only suite cannot answer what the case read or how it was judged. */
function replayRecords(root: string, file: string, asked: NativeJourneyCase, cacheRoot: string): { ran: NativeTestRan; recording: string; suite?: string }[] {
  return [...eachTestRan(root, file, [asked.name], cacheRoot)].flatMap(({ ran: [one], recording, suite }) =>
    one?.test?.name === asked.name && one.test.file === asked.file ? [{ ran: one, recording, ...(suite === undefined ? {} : { suite }) }] : [],
  );
}

/** What a test of `file` read in one recording, from what it ran there. Undefined when the file's run did not finish there. */
function readIn(coverage: TestCoverageView, ran: NativeTestRan, file: string): TestRead | undefined {
  const own = findString(coverage, file);
  const row = Array.from({ length: coverage.testPath.length }, (_, test) => test).find((test) => coverage.testPath.at(test) === own);
  if (row === undefined || coverage.testComplete.at(row) !== 1) return undefined;
  const preconditions: TestRead['preconditions'][number][] = [];
  for (let input = coverage.testPreconditions.at(row); input < coverage.testPreconditions.at(row + 1); input += 1) {
    preconditions.push({ name: coverage.string(coverage.preconditionName.at(input)), digest: coverage.string(coverage.preconditionDigest.at(input)) });
  }
  const modules: ModuleRead[] = [];
  const mode = instrumentModeOf(coverage.instrumentation);
  const walked = mode === 'loads' ? undefined : mode;
  const ranIn = new Map(identified(coverage, ran.modules).map(({ module, regions }) => [module, regions]));
  const instrumented = (at: number): boolean => coverage.moduleInstrumented.at(at) === 1;
  // Every module the run loaded with probes: its own region and what ran as it loaded are credited to no test, and any test of the file may read them.
  for (const module of probedIn(coverage)) {
    // Each text the record holds the module by: one that is not the checkout's alone leaves its regions to say whether it still holds.
    const digests = [...new Set(findModules(coverage, module).filter(instrumented).map((at) => coverage.string(coverage.moduleSource.at(at))))];
    const blocks = recordedBlocks(coverage, module);
    const named = (identity: Asked['identity']): string[] => (identity === undefined ? [] : [`${identity.key}\0${identity.digest}`]);
    const entered = ranIn.get(module) ?? [];
    // A region only other tests entered is theirs; one this test entered, or no test did, is read.
    const ours = new Set(entered.filter(({ region }) => region.entered || region.others === 0).flatMap(({ identity }) => named(identity)));
    const theirs = new Set(entered.filter(({ region }) => !region.entered && region.others > 0).flatMap(({ identity }) => named(identity)).filter((each) => !ours.has(each)));
    const regionsOf = (): NonNullable<ModuleRead['regions']> => [...new Map(blocks.filter((block) => coverage.blockSource.at(block) === 1).map((block) => {
      const held = blockIdentity(coverage, block);
      return [named(held)[0]!, held] as const;
    })).entries()].filter(([at]) => !theirs.has(at)).map(([, held]) => held);
    modules.push({ module, digests, ...(walked === undefined ? {} : { mode: walked, regions: regionsOf() }) });
  }
  return { preconditions, modules };
}

/**
 * The source regions each asked test entered in every suite that recorded it,
 * once each, fewest other tests first, and the modules that suite's recording
 * probes: one answer to a name, in the order asked, every suite's recording
 * read once for their regions.
 */
export function enteredRegions(
  root: string,
  file: string,
  names: readonly string[],
  recorded: (name: string) => boolean,
): { tests: ({ test: NativeJourneyCase; suite?: string; regions: Asked[]; probed: readonly string[] } | ExtremeRefusal)[]; unread: string[] } {
  const read = [...eachTestRan(root, file, names)];
  const unread = read.flatMap(({ suite, unread }) => unread === undefined ? [] : [suite === undefined ? unread.reason : `${suite}: ${unread.reason}`]);
  const suites = read.filter((suite) => suite.unread === undefined);
  const named = names.map((name, at) => {
    const candidates = suites.filter(({ ran }) => ran[at]!.test != null);
    const exact = candidates.filter(({ ran }) => ran[at]!.test?.name === name);
    if (exact.length > 0) return { matches: exact };
    // A recorded full name can belong to an unreadable suite. A substring cannot stand in for it.
    if ((candidates.length > 0 || unread.length > 0) && recorded(name)) {
      return { matches: [], refused: `no readable suite record names the test \`${name}\`` };
    }
    return { matches: candidates };
  });
  // Each suite's recording read for the tests it alone recorded.
  const answered = new Map(
    suites.flatMap((suite) => {
      const { ran, recording } = suite;
      const asked = named.flatMap(({ matches }, at) => (matches.length === 1 && matches[0] === suite ? [at] : []));
      if (asked.length === 0) return [];
      return askCoverageFile(recording, (coverage) => {
        const probed = [...probedIn(coverage)];
        return asked.map((at) => [at, { test: ran[at]!.test!, ...(suite.suite === undefined ? {} : { suite: suite.suite }), regions: regionsEntered(coverage, ran[at]!.modules), probed }] as const);
      });
    }),
  );
  const noTest = unread.length === 0 ? 'the recording names no test to read' : 'no readable suite record names the test';
  const tests = named.map(
    ({ matches, refused }, at) =>
      answered.get(at) ??
      (matches.length === 0
        ? { refused: refused ?? suites.map((suite) => suite.ran[at]!.notRecorded).find((why) => why != null) ?? noTest }
        : { refused: 'more than one suite recorded the test, so which recording names the regions to break cannot be told: ask from a checkout whose record holds one suite for it' }),
  );
  return { tests, unread };
}

/** Each module the recording loaded with probes, once: the files the record probes, whether a test entered them or not. */
function probedIn(coverage: TestCoverageView): Set<string> {
  return new Set(Array.from({ length: coverage.modulePath.length }, (_, at) => at).filter((at) => coverage.moduleInstrumented.at(at) === 1).map((at) => coverage.string(coverage.modulePath.at(at))));
}

/** The key shared by a recorded region and its matching row in today's cut. */
export const enteredRegionKey = (mode: WalkMode | undefined, file: string, key: string, digest: string): string => `${mode ?? ''}\0${file}\0${key}\0${digest}`;

/** The source regions one test entered in a recording, once each, fewest other tests first. */
function regionsEntered(coverage: TestCoverageView, modules: readonly NativeRanModule[]): Asked[] {
  const mode = instrumentModeOf(coverage.instrumentation);
  const walked = mode === 'loads' ? undefined : mode;
  const regions = new Map<string, Asked>();
  for (const { file: module, regions: ranRegions } of modules) {
    const blocks = recordedBlocks(coverage, module);
    for (const region of ranRegions.filter(({ entered, source }) => entered && source)) {
      const identity = identityOf(coverage, blocks, region);
      const key = identity === undefined
        ? `${walked ?? ''}\0${module}\0${region.kind}\0${region.function ?? ''}\0${region.line}\0${region.end}`
        : enteredRegionKey(walked, module, identity.key, identity.digest);
      const held = regions.get(key);
      if (held === undefined || region.others < held.region.others) regions.set(key, { region: placed(module, region), key, mode: walked, identity });
    }
  }
  return [...regions.values()].sort(askedOrder);
}

/** Fewest other tests first, then by file and place: the order regions are broken in, so a cap keeps the ones the fewest tests share. */
export const askedOrder = (a: Asked, b: Asked): number =>
  a.region.others - b.region.others || codeUnitOrder(a.region.file, b.region.file) || a.region.line - b.region.line || a.region.end - b.region.end;

function placed(file: string, region: NativeRanRegion): ExtremeRegion {
  const { kind, line, end, others } = region;
  return { file, kind, line, end, others, ...(region.function == null ? {} : { function: region.function }) };
}

/** Every block the recording holds for the module's instrumented rows. */
function recordedBlocks(coverage: TestCoverageView, module: string): number[] {
  return findModules(coverage, module)
    .filter((row) => coverage.moduleInstrumented.at(row) === 1)
    .flatMap((row) => Array.from({ length: coverage.moduleBlocks.at(row + 1) - coverage.moduleBlocks.at(row) }, (_, at) => coverage.moduleBlocks.at(row) + at));
}

/** The identity of the one recorded block the region was entered as, by its kind, its lines and its name; undefined when no one block is. */
function identityOf(coverage: TestCoverageView, blocks: readonly number[], region: NativeRanRegion): Asked['identity'] {
  const found = new Map<string, { key: string; digest: string }>();
  for (const block of blocks) {
    if (BLOCK_KINDS[coverage.blockKind.at(block)] !== region.kind || coverage.blockSource.at(block) !== 1) continue;
    if (coverage.blockStart.at(block) !== region.line || coverage.blockEnd.at(block) !== region.end) continue;
    if (region.function != null && coverage.string(coverage.blockName.at(block)) !== region.function) continue;
    const held = blockIdentity(coverage, block);
    found.set(`${held.key}\0${held.digest}`, held);
  }
  return found.size === 1 ? [...found.values()][0] : undefined;
}

/** A recorded block's identity: its {@link regionKey} and digest. */
function blockIdentity(coverage: TestCoverageView, block: number): NonNullable<Asked['identity']> {
  const key = regionKey({ kind: BLOCK_KINDS[coverage.blockKind.at(block)]!, name: coverage.string(coverage.blockName.at(block)), path: coverage.string(coverage.blockPath.at(block)), source: true });
  return { key, digest: coverage.string(coverage.blockDigest.at(block)) };
}

/** Each source region a test's run recorded in each of `modules`, with the identity of the block it was entered as: the one walk every reader of a test's regions takes. */
function identified(coverage: TestCoverageView, modules: readonly NativeRanModule[]): { readonly module: string; readonly regions: readonly { readonly region: NativeRanRegion; readonly identity: Asked['identity'] }[] }[] {
  return modules.map(({ file: module, regions }) => {
    const blocks = recordedBlocks(coverage, module);
    return { module, regions: regions.filter((region) => region.source).map((region) => ({ region, identity: identityOf(coverage, blocks, region) })) };
  });
}

interface CutRow {
  readonly row: CoverageBlock;
  readonly block: Block;
  readonly key: string;
}

/** One file as the checkout holds it now, cut as a seam under the recording's probes would cut it. */
export interface Cut {
  readonly path: string;
  readonly source: string;
  /** Each row the cut makes at the file's own lines, beside the block it was made from and its {@link regionKey}. */
  readonly rows: readonly CutRow[];
  readonly rowsByBlock: ReadonlyMap<Block, CutRow>;
  readonly rowsByKey: ReadonlyMap<string, readonly CutRow[]>;
  /** Every block the cut made, by its ordinal, so a block's `owner` is read rather than rebuilt from overlapping spans. */
  readonly blocks: ReadonlyMap<number, Block>;
}

export async function cutOf(root: string, file: string, mode: WalkMode): Promise<Cut | undefined> {
  const path = await realpath(join(root, file)).catch(() => undefined);
  if (path === undefined) return undefined;
  const source = await readFile(path, 'utf8');
  const cut = sourceCut(source, path, mode);
  if (cut === undefined) return undefined;
  const blocks = new Map(cut.blocks.map((block) => [block.ordinal, block]));
  const rows = cut.rows.flatMap((row) => {
    const block = blocks.get(row.ordinal);
    return block === undefined ? [] : [{ row, block, key: regionKey(row) }];
  });
  const rowsByKey = new Map<string, CutRow[]>();
  for (const row of rows) {
    const group = rowsByKey.get(row.key);
    if (group === undefined) rowsByKey.set(row.key, [row]);
    else group.push(row);
  }
  return { path, source, rows, blocks, rowsByKey, rowsByBlock: new Map(rows.map((row) => [row.block, row])) };
}

/** Rows of a structural key, and those that also hold the recorded digest. */
export function matchingCutRows(cut: Cut, key: string, digest: string): { named: readonly CutRow[]; exact: readonly CutRow[] } {
  const named = cut.rowsByKey.get(key) ?? [];
  return { named, exact: named.filter(({ row }) => row.digest === digest) };
}

/** One break of a region: the file's text with it made, or why it cannot be made. */
export type Broken = { readonly operator: RegionOperator } & ({ readonly text: string } | { readonly reason: string });

/**
 * The region's breaks: the cut file's text with the recorded region broken in
 * the extreme each way `operators` names, and where the block stands now; or
 * why it cannot be broken at all. The block is the one row of today's cut that
 * carries the recorded region's {@link regionKey} and digest; a region whose
 * digest moved is not broken.
 */
export function extremeBreak(cut: Cut, identity: NonNullable<Asked['identity']>, operators: readonly RegionOperator[]): { breaks: Broken[]; block: Block; line: number; endLine: number; apart: ReadonlySet<string> } | { reason: string } {
  const { named, exact: held } = matchingCutRows(cut, identity.key, identity.digest);
  if (named.length === 0) return { reason: 'no region the file is cut into now is the one the record holds' };
  // Regions the walk names alike, such as two callbacks to one method, are told apart by what each holds.
  if (held.length > 1) return { reason: 'more than one region of the file is the one the record holds, so which to break cannot be told' };
  const [match] = held;
  if (match === undefined) return { reason: 'its source changed since the recording, so the record says nothing about it as it is now' };
  const { row, block } = match;
  if (row.startLine === undefined || row.endLine === undefined) return { reason: 'the region stands at no line of the file' };
  const breaks = operators.map((operator): Broken => {
    const broken = breakText(cut.path, cut.source, block, operator);
    if ('reason' in broken) return { operator, ...broken };
    // A branch taken always keeps its text, and so its digest: only a break that rewrites the region can take another's form.
    if (operator === 'alwaysTaken') return { operator, ...broken };
    // A region of the key already in the form this one is broken to would hold its digest in the broken run: the run would not say which was entered.
    const emptied = broken.text.slice(block.start, block.end + broken.text.length - cut.source.length);
    if (named.some((each) => each !== match && cut.source.slice(each.block.start, each.block.end) === emptied)) {
      return { operator, reason: 'another region the walk names alike already holds the broken form, so which of the two a run enters cannot be told' };
    }
    return { operator, ...broken };
  });
  const apart = new Set(named.filter((each) => each !== match).map((each) => each.row.digest));
  return { breaks, block, line: row.startLine, endLine: row.endLine, apart };
}
