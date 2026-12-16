// compass: variance-authority.reach
/**
 * The verdicts `protectionOf` keeps between asks of one test file under one
 * command, each by what the run that gave it read, as that run's record says:
 * the broken region's text, and the judged test's reads in the unbroken run —
 * each file it ran under by its digest, and each region it entered, the
 * module's own among them. A kept verdict answers an ask only while each read
 * still holds, so a region edited that no test entered keeps every verdict, and
 * one a test entered runs that test's breaks again. They live under the
 * record's cache root, beside the record they are read with.
 */

import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { digestString } from '../digest.js';
import { instrumentationId } from '../instrument/identity.js';
import type { Block, WalkMode } from '../instrument/spliced.js';
import { cacheRootFor } from '../test-selection/cache-layers.js';
import { sourceCut } from '../test-selection/coverage-rows.js';
import { regionKey } from '../test-selection/region-key.js';
import { writeCoverageBytes } from '../test-selection/record-location.js';
import { recordedConditionOwner } from './asked-tests.js';
import { cutOf, matchingCutRows, type Cut, type TestRead } from './extreme.js';
import { noticedBy, type ExtremePolicy, type Verdict } from './extreme-policy.js';
import type { Kept, KeptVerdict, Learnt } from './reuse.js';

/** Bumped when an older kept file cannot be read safely by this release. */
const VERSION = 12;

/** A test as the unbroken run left it: what it read, why it was left out of every verdict when it was, and the digest that names those reads. */
interface KeptTest {
  readonly reads: TestRead;
  /** The case this ask selected, even when the replay could not identify it alone. */
  readonly asked?: NonNullable<TestRead['case']>;
  readonly left?: string;
  readonly cases: number;
  readonly of: string;
}

interface Store {
  readonly version: number;
  /** The test file the producer used. Old stores still count unlayered verdicts. */
  readonly file?: string;
  /** What a break may take, as the last unbroken run measured it. */
  readonly deadline: number;
  /** Why the last canary said nothing, when it did not. */
  readonly canary?: string;
  /** Whether the last run that repeats cases said no plan: the runner has no seam. */
  readonly seamless?: true;
  /** Whether the last ask ran one run at a time: its runs at once collided, and one alone did not. */
  readonly alone?: true;
  readonly tests: Readonly<Record<string, KeptTest>>;
  /** Break key and test, with the mode used to cut the broken region. */
  readonly asked?: Readonly<Record<string, Readonly<Record<string, WalkMode>>>>;
  readonly verdicts: Readonly<Record<string, Readonly<Record<string, KeptVerdict & { readonly of: string }>>>>;
}

/** The ask the kept verdicts are for: what a run of it reads besides the files it serves. */
export interface KeptAsk {
  readonly root: string;
  readonly file: string;
  readonly command: readonly string[];
  readonly cwd: string;
  readonly policy: Pick<ExtremePolicy, 'breaks' | 'fine' | 'deadline' | 'attempt'>;
  /** The exact case chosen by the source recording, by the name the verdict uses. */
  readonly cases?: ReadonlyMap<string, NonNullable<TestRead['case']>>;
}

/** The verdicts an earlier ask of `ask` kept for `tests`, each answering only while what its test read holds. */
export async function keptVerdicts(ask: KeptAsk, tests: readonly string[]): Promise<Kept> {
  const store = await storeOf(ask);
  const files = new Map<string, Promise<string | undefined>>();
  const holding = new Map<string, { left?: string; cases: number }>();
  for (const test of tests) {
    const kept = store?.tests[test];
    const asked = ask.cases?.get(test);
    if (kept !== undefined && (asked === undefined || sameCase(kept.asked, asked)) && (await readsHold(ask.root, kept.reads, files))) holding.set(test, { cases: kept.cases, ...(kept.left === undefined ? {} : { left: kept.left }) });
  }
  return {
    ...(store === undefined ? {} : { deadline: store.deadline, ...(store.canary === undefined ? {} : { canary: store.canary }), ...(store.seamless === true ? { seamless: true } : {}), ...(store.alone === true ? { alone: true } : {}) }),
    holding,
    verdict: (key, test) => {
      const kept = store === undefined ? undefined : heldVerdict(store, holding, key, test);
      return kept === undefined ? undefined : { verdict: kept.verdict, ...(kept.stop === undefined ? {} : { stop: kept.stop }) };
    },
  };
}

/** The verdict `store` kept of `test` on the break `key`, while the test's reads hold and it was judged on what they are now. */
function heldVerdict(store: Store, holding: { has(test: string): boolean }, key: string, test: string): (KeptVerdict & { readonly of: string }) | undefined {
  const kept = store.verdicts[key]?.[test];
  return kept === undefined || !holding.has(test) || verdictOwner(store.tests, test, kept.of) === undefined ? undefined : kept;
}

/** The stored test whose unbroken reads produced a verdict. Whether those reads still hold is a separate check. */
function verdictOwner(tests: Store['tests'], test: string, of: string): KeptTest | undefined {
  const owner = tests[test];
  return owner?.of === of ? owner : undefined;
}

/**
 * Keep what one ask learnt beside what earlier asks kept: a test with fresh
 * reads replaces its kept ones, and one whose run's record did not say what it
 * read is dropped; a verdict is kept on the reads of its test, and one whose
 * test read otherwise since is dropped.
 */
export async function keepVerdicts(ask: KeptAsk, learnt: Learnt): Promise<void> {
  const store = await storeOf(ask);
  const tests: Record<string, KeptTest> = { ...store?.tests };
  for (const [test, { reads, left, cases }] of learnt.tests) {
    if (reads === undefined) {
      delete tests[test];
      continue;
    }
    // The digest naming the reads: a module its regions key by those regions, so an edit to a region the test did not enter leaves the name, and every other file by its text's digest.
    const asked = ask.cases?.get(test);
    const { case: recorded, ...read } = reads;
    const precise = sameCase(recorded, asked) ? recorded : undefined;
    const of = digestString(JSON.stringify([read.preconditions, read.modules.map(({ digests, ...read }) => (read.regions === undefined ? { ...read, digests } : read)), ...(asked === undefined ? [] : [asked, precise])]));
    tests[test] = { reads: { ...read, ...(precise === undefined ? {} : { case: precise }) }, ...(asked === undefined ? {} : { asked }), cases, ...(left === undefined ? {} : { left }), of };
  }
  const asked: Record<string, Record<string, WalkMode>> = {};
  for (const [key, byTest] of Object.entries(store?.asked ?? {})) asked[key] = { ...byTest };
  for (const { key, test, mode } of learnt.asked ?? []) (asked[key] ??= {})[test] = mode;
  const verdicts: Record<string, Record<string, KeptVerdict & { of: string }>> = {};
  for (const [key, byTest] of Object.entries(store?.verdicts ?? {})) {
    for (const [test, kept] of Object.entries(byTest)) if (verdictOwner(tests, test, kept.of) !== undefined) (verdicts[key] ??= {})[test] = kept;
  }
  for (const { key, test, verdict, stop } of learnt.verdicts) {
    const of = tests[test]?.of;
    if (of !== undefined) (verdicts[key] ??= {})[test] = { verdict, ...(stop === undefined ? {} : { stop }), of };
  }
  const next: Store = { version: VERSION, file: ask.file, deadline: learnt.deadline, ...(learnt.canary === undefined ? {} : { canary: learnt.canary }), ...(learnt.seamless === true ? { seamless: true as const } : {}), ...(learnt.alone === true ? { alone: true as const } : {}), tests, asked, verdicts };
  await writeCoverageBytes(storePath(ask), new TextEncoder().encode(JSON.stringify(next)));
}

function sameCase(one: TestRead['case'], other: TestRead['case']): boolean {
  return one !== undefined && other !== undefined && one.id === other.id && one.suite === other.suite;
}

/** The identity of one break, including the region's entire text and the fine edit's offsets when it has them. */
export function keptBreakKey(
  file: string,
  identity: { readonly key: string; readonly digest: string },
  source: string,
  block: { readonly start: number; readonly end: number },
  operator: string,
  site?: { readonly start: number; readonly end: number; readonly change: string },
): string {
  return JSON.stringify([
    file, identity.key, identity.digest, digestString(source.slice(block.start, block.end)), operator,
    ...(site === undefined ? [] : [site.start - block.start, site.end - block.start, site.change]),
  ]);
}

/** One file per ask, apart for each probe recipe and each deadline a break has, since a verdict judged under one deadline is not another's, and since a recipe cuts its own regions and its runs record under its own identity. */
function storePath({ root, file, command, cwd, policy }: KeptAsk): string {
  const key = [VERSION, instrumentationId('presence'), instrumentationId('entries'), instrumentationId('loads'), file, command, cwd, policy.breaks, policy.fine, policy.deadline, policy.attempt];
  return join(cacheRootFor(root), 'proves', `${digestString(JSON.stringify(key)).replaceAll(':', '-')}.json`);
}

/** What the kept verdicts say of one region: how many of its breaks a held verdict judged, and how many of those every test that reached it let through. */
export interface KeptStrength {
  readonly breaks: number;
  readonly survived: number;
}

/** An asked break and any kept judgment for it. No verdict is given when its reads changed. */
export interface KeptBreak {
  readonly file: string;
  readonly region: string;
  readonly key: string;
  readonly operator: string;
  /** Look up the nearest recorded owner of a forced condition, when the kept read can place it. */
  readonly condition?: <Owner>(read: (region: string) => Owner | undefined) => Owner | undefined;
  /** Offsets inside the broken region and the change to make, for a fine break. */
  readonly change?: { readonly start: number; readonly end: number; readonly text: string };
  /** Absent when the replay could not be tied to the case the original recording named. */
  readonly test?: NonNullable<TestRead['case']> & { readonly file: string; readonly name: string };
  readonly verdict?: Verdict;
  /** This identity was asked and no judgment was kept. */
  readonly askedOnly?: true;
  /** The judgment predates the inventory of asked breaks. */
  readonly inventoryMissing?: true;
}

/**
 * Every verdict any ask of `proves` kept for a region, while what its test read holds, by file and by the
 * region's key (`regionKey` of `region-key`). `onBreak` also reads asked breaks without a verdict. Runs nothing.
 */
export async function keptStrength(root: string, onBreak?: (one: KeptBreak) => void): Promise<ReadonlyMap<string, ReadonlyMap<string, KeptStrength>>> {
  const directory = join(cacheRootFor(root), 'proves');
  // bound: one file per ask of `proves` made in this checkout, not per file of it.
  const names = await readdir(directory).catch(() => [] as string[]);
  const texts = new Map<string, Promise<string | undefined>>();
  const cuts = new Map<string, Promise<Cut | undefined>>();
  const breaks = new Map<string, Map<string, Map<string, boolean>>>();
  for (const name of names.filter((one) => one.endsWith('.json')).sort(codeUnitOrder)) {
    const store = await readStore(join(directory, name));
    if (store === undefined) continue;
    const holding = new Set<string>();
    for (const [test, kept] of Object.entries(store.tests)) if (await readsHold(root, kept.reads, texts)) holding.add(test);
    const asked = onBreak === undefined ? {} : store.asked ?? {};
    for (const key of new Set([...Object.keys(store.verdicts), ...Object.keys(asked)])) {
      const [file, region, digest, whole, operator, start, end, text] = JSON.parse(key) as [string, string, string, string, string, number?, number?, string?];
      const byTest = store.verdicts[key] ?? {};
      const askedBy = asked[key] ?? {};
      for (const test of new Set([...Object.keys(byTest), ...Object.keys(askedBy)])) {
        const owner = store.tests[test];
        const kept = byTest[test];
        const mode = askedBy[test];
        const recorded = kept !== undefined && kept.of === owner?.of && kept.verdict !== 'unjudged' ? kept.verdict : undefined;
        if (recorded === undefined && mode === undefined) continue;
        const held = holding.has(test);
        if (onBreak === undefined && (!held || recorded === undefined || (!noticedBy(recorded) && recorded !== 'survived'))) continue;
        const read = recorded === undefined ? undefined : owner?.reads.modules.find((one) => one.module === file);
        const fromVerdict = read === undefined ? undefined : await regionStands(root, read, { region, digest, whole }, cuts, texts);
        const verdict = fromVerdict === undefined ? undefined : recorded;
        const standing = fromVerdict ?? (mode === undefined ? undefined : await regionInCut(root, file, mode, { region, digest, whole }, cuts));
        if (standing === undefined) continue;
        const condition: KeptBreak['condition'] = operator === 'alwaysTaken' && standing !== true
          ? (read) => recordedConditionOwner(standing.cut, standing.block, ({ key }) => read(key))
          : undefined;
        const change = start === undefined || end === undefined || text === undefined ? undefined : { start, end, text };
        const located = owner?.reads.case === undefined || store.file === undefined ? undefined : { ...owner.reads.case, file: store.file, name: test };
        onBreak?.({
          file, region, key, operator,
          ...(condition === undefined ? {} : { condition }),
          ...(change === undefined ? {} : { change }),
          ...(located === undefined ? {} : { test: located }),
          ...(held && verdict !== undefined ? { verdict } : {}),
          ...(verdict === undefined ? { askedOnly: true } : {}),
          ...(mode === undefined ? { inventoryMissing: true } : {}),
        });
        if (!held || verdict === undefined || (!noticedBy(verdict) && verdict !== 'survived')) continue;
        const regions = breaks.get(file) ?? breaks.set(file, new Map()).get(file)!;
        const each = regions.get(region) ?? regions.set(region, new Map()).get(region)!;
        each.set(key, each.get(key) === true || noticedBy(verdict));
      }
    }
  }
  return new Map([...breaks].map(([file, regions]) => [file, new Map([...regions].map(([region, each]) => [region, { breaks: each.size, survived: [...each.values()].filter((noticed) => !noticed).length }]))]));
}

/**
 * Whether the region a break was kept by still has the text it was judged on: its file's text the test read holds, or
 * today's cut holds a row of its key and own digest whose whole text, functions inside it included, digests as it did.
 * The test's reads hold only the regions it entered, and a function inside the region it did not enter can change.
 */
async function regionStands(
  root: string,
  read: TestRead['modules'][number],
  kept: { region: string; digest: string; whole: string },
  cuts: Map<string, Promise<Cut | undefined>>,
  texts: Map<string, Promise<string | undefined>>,
): Promise<true | { readonly cut: Cut; readonly block: Block } | undefined> {
  if (read.regions === undefined) {
    const text = await readText(root, read.module, texts);
    return text !== undefined && read.digests.every((each) => each === digestString(text)) ? true : undefined;
  }
  return regionInCut(root, read.module, read.mode, kept, cuts);
}

/** Find the current cut for a break, even when its ask kept no unbroken reads. */
async function regionInCut(
  root: string,
  file: string,
  mode: WalkMode,
  kept: { region: string; digest: string; whole: string },
  cuts: Map<string, Promise<Cut | undefined>>,
): Promise<true | { readonly cut: Cut; readonly block: Block } | undefined> {
  const at = `${file}\0${mode}`;
  if (!cuts.has(at)) cuts.set(at, cutOf(root, file, mode));
  const cut = await cuts.get(at)!;
  if (cut === undefined) return undefined;
  const { exact } = matchingCutRows(cut, kept.region, kept.digest);
  const matching = exact.find(({ block }) => digestString(cut.source.slice(block.start, block.end)) === kept.whole);
  if (matching === undefined) return undefined;
  return exact.length === 1 ? { cut, block: matching.block } : true;
}

async function storeOf(ask: KeptAsk): Promise<Store | undefined> {
  return readStore(storePath(ask));
}

async function readStore(path: string): Promise<Store | undefined> {
  try {
    const store = JSON.parse(await readFile(path, 'utf8')) as Store;
    return store.version === VERSION ? store : undefined;
  } catch {
    // None kept yet, or a file that does not read, which keeps nothing.
    return undefined;
  }
}

/** Whether each read still holds in the checkout: every file the test ran under has the text it ran over — the digest is the text's as `readFile` reads it, as a record's is — and every module it entered has its text, or every region the test entered in it. */
async function readsHold(root: string, { preconditions, modules }: TestRead, files: Map<string, Promise<string | undefined>>): Promise<boolean> {
  for (const { name, digest } of preconditions) {
    const text = await readText(root, name, files);
    if (text === undefined || digestString(text) !== digest) return false;
  }
  for (const read of modules) {
    const text = await readText(root, read.module, files);
    if (text === undefined) return false;
    if (read.digests.every((each) => each === digestString(text))) continue;
    if (read.regions === undefined) return false;
    // Each source region of the file cut as the record's probes cut it: the module's own holds its lines outside every other.
    const cut = sourceCut(text, join(root, read.module), read.mode);
    const held = new Set(cut?.rows.filter((row) => row.source).map((row) => `${regionKey(row)}\0${row.digest}`));
    if (cut === undefined || read.regions.some(({ key, digest }) => !held.has(`${key}\0${digest}`))) return false;
  }
  return true;
}

function readText(root: string, file: string, files: Map<string, Promise<string | undefined>>): Promise<string | undefined> {
  const at = join(root, file);
  const known = files.get(at);
  if (known !== undefined) return known;
  const text = readFile(at, 'utf8').catch(() => undefined);
  files.set(at, text);
  return text;
}
