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
import { cacheRootFor } from '../test-selection/cache-layers.js';
import { regionKey, sourceCut } from '../test-selection/coverage-rows.js';
import { writeCoverageBytes } from '../test-selection/record-location.js';
import { cutOf, type Cut, type TestRead } from './extreme.js';
import { noticedBy, type ExtremePolicy } from './extreme-policy.js';
import type { Kept, KeptVerdict, Learnt } from './reuse.js';

/** Bumped when what a kept file holds changes shape, or a verdict it keeps would now be read otherwise, so an older one is read as none. */
const VERSION = 9;

/** A test as the unbroken run left it: what it read, why it was left out of every verdict when it was, and the digest that names those reads. */
interface KeptTest {
  readonly reads: TestRead;
  readonly left?: string;
  readonly cases: number;
  readonly of: string;
}

interface Store {
  readonly version: number;
  /** What a break may take, as the last unbroken run measured it. */
  readonly deadline: number;
  /** Why the last canary said nothing, when it did not. */
  readonly canary?: string;
  /** Whether the last run that repeats cases said no plan: the runner has no seam. */
  readonly seamless?: true;
  /** Whether the last ask ran one run at a time: its runs at once collided, and one alone did not. */
  readonly alone?: true;
  readonly tests: Readonly<Record<string, KeptTest>>;
  readonly verdicts: Readonly<Record<string, Readonly<Record<string, KeptVerdict & { readonly of: string }>>>>;
}

/** The ask the kept verdicts are for: what a run of it reads besides the files it serves. */
export interface KeptAsk {
  readonly root: string;
  readonly file: string;
  readonly command: readonly string[];
  readonly cwd: string;
  readonly policy: Pick<ExtremePolicy, 'breaks' | 'fine' | 'deadline' | 'attempt'>;
}

/** The verdicts an earlier ask of `ask` kept for `tests`, each answering only while what its test read holds. */
export async function keptVerdicts(ask: KeptAsk, tests: readonly string[]): Promise<Kept> {
  const store = await storeOf(ask);
  const files = new Map<string, Promise<string | undefined>>();
  const holding = new Map<string, { left?: string; cases: number }>();
  for (const test of tests) {
    const kept = store?.tests[test];
    if (kept !== undefined && (await readsHold(ask.root, kept.reads, files))) holding.set(test, { cases: kept.cases, ...(kept.left === undefined ? {} : { left: kept.left }) });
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
  return kept === undefined || !holding.has(test) || kept.of !== store.tests[test]!.of ? undefined : kept;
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
    const of = digestString(JSON.stringify([reads.preconditions, reads.modules.map(({ digests, ...read }) => (read.regions === undefined ? { ...read, digests } : read))]));
    tests[test] = { reads, cases, ...(left === undefined ? {} : { left }), of };
  }
  const verdicts: Record<string, Record<string, KeptVerdict & { of: string }>> = {};
  for (const [key, byTest] of Object.entries(store?.verdicts ?? {})) {
    for (const [test, kept] of Object.entries(byTest)) if (kept.of === tests[test]?.of) (verdicts[key] ??= {})[test] = kept;
  }
  for (const { key, test, verdict, stop } of learnt.verdicts) {
    const of = tests[test]?.of;
    if (of !== undefined) (verdicts[key] ??= {})[test] = { verdict, ...(stop === undefined ? {} : { stop }), of };
  }
  const next: Store = { version: VERSION, deadline: learnt.deadline, ...(learnt.canary === undefined ? {} : { canary: learnt.canary }), ...(learnt.seamless === true ? { seamless: true as const } : {}), ...(learnt.alone === true ? { alone: true as const } : {}), tests, verdicts };
  await writeCoverageBytes(storePath(ask), new TextEncoder().encode(JSON.stringify(next)));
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

/**
 * Every verdict any ask of `proves` kept for a region of `files`, or of any file when none are named, while what its test read holds, by file and by the
 * region's key (`regionKey` of `coverage-rows`): the reader `grow` asks of strength, running nothing.
 */
export async function keptStrength(root: string, files?: ReadonlySet<string>): Promise<ReadonlyMap<string, ReadonlyMap<string, KeptStrength>>> {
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
    for (const [key, byTest] of Object.entries(store.verdicts)) {
      const [file, region, digest, whole] = JSON.parse(key) as [string, string, string, string];
      if (files !== undefined && !files.has(file)) continue;
      for (const test of Object.keys(byTest)) {
        const kept = heldVerdict(store, holding, key, test);
        if (kept === undefined || (!noticedBy(kept.verdict) && kept.verdict !== 'survived')) continue;
        const read = store.tests[test]!.reads.modules.find((one) => one.module === file);
        if (read === undefined || !(await regionStands(root, read, { region, digest, whole }, cuts))) continue;
        const regions = breaks.get(file) ?? breaks.set(file, new Map()).get(file)!;
        const each = regions.get(region) ?? regions.set(region, new Map()).get(region)!;
        each.set(key, each.get(key) === true || noticedBy(kept.verdict));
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
async function regionStands(root: string, read: TestRead['modules'][number], kept: { region: string; digest: string; whole: string }, cuts: Map<string, Promise<Cut | undefined>>): Promise<boolean> {
  if (read.regions === undefined) return true;
  if (read.mode === undefined) return false;
  const at = `${read.module}\0${read.mode}`;
  if (!cuts.has(at)) cuts.set(at, cutOf(root, read.module, read.mode));
  const cut = await cuts.get(at)!;
  return cut?.rows.some(({ row, block, key }) => key === kept.region && row.digest === kept.digest && digestString(cut.source.slice(block.start, block.end)) === kept.whole) === true;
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
  const textOf = (name: string): Promise<string | undefined> => {
    const at = join(root, name);
    if (!files.has(at)) files.set(at, readFile(at, 'utf8').catch(() => undefined));
    return files.get(at)!;
  };
  for (const { name, digest } of preconditions) {
    const text = await textOf(name);
    if (text === undefined || digestString(text) !== digest) return false;
  }
  for (const read of modules) {
    const text = await textOf(read.module);
    if (text === undefined) return false;
    if (read.digests.every((each) => each === digestString(text))) continue;
    if (read.regions === undefined || read.mode === undefined) return false;
    // Each source region of the file cut as the record's probes cut it: the module's own holds its lines outside every other.
    const cut = sourceCut(text, join(root, read.module), read.mode);
    const held = new Set(cut?.rows.filter((row) => row.source).map((row) => `${regionKey(row)}\0${row.digest}`));
    if (cut === undefined || read.regions.some(({ key, digest }) => !held.has(`${key}\0${digest}`))) return false;
  }
  return true;
}
