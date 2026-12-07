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

import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { digestString } from '../digest.js';
import { instrumentationId } from '../instrument/identity.js';
import type { WalkMode } from '../instrument/spliced.js';
import { cacheRootFor } from '../test-selection/cache-layers.js';
import { regionKey, sourceCut } from '../test-selection/coverage-rows.js';
import { writeCoverageBytes } from '../test-selection/record-location.js';
import type { TestRead } from './extreme.js';
import type { ExtremePolicy, Stop, Verdict } from './extreme-policy.js';

/** Bumped when what a kept file holds changes shape, so an older one is read as none. */
const VERSION = 2;

/** A test as the unbroken run left it: what it read, why it was left out of every verdict when it was, and the digest that names those reads. */
interface KeptTest {
  readonly reads: TestRead;
  readonly left?: string;
  readonly of: string;
}

/** A verdict a break's run gave, with how the test stopped under it, and the reads of the test it was given on. */
export interface KeptVerdict {
  readonly verdict: Verdict;
  readonly stop?: Stop;
}

interface Store {
  readonly version: number;
  /** What a break may take, as the last unbroken run measured it. */
  readonly deadline: number;
  /** Why the last canary said nothing, when it did not. */
  readonly canary?: string;
  readonly tests: Readonly<Record<string, KeptTest>>;
  readonly verdicts: Readonly<Record<string, Readonly<Record<string, KeptVerdict & { readonly of: string }>>>>;
}

/** The ask the kept verdicts are for: what a run of it reads besides the files it serves. */
export interface KeptAsk {
  readonly root: string;
  readonly file: string;
  readonly command: readonly string[];
  readonly cwd: string;
  readonly policy: Pick<ExtremePolicy, 'breaks' | 'thrown'>;
}

/** What an earlier ask kept for this one: the tests whose reads still hold, with why each was left out when it was, and their verdicts. */
export interface Kept {
  readonly deadline?: number;
  readonly canary?: string;
  readonly holding: ReadonlyMap<string, { readonly left?: string }>;
  /** The test's kept verdict on the break `key` names, while its reads hold. */
  verdict(key: string, test: string): KeptVerdict | undefined;
}

/** What one ask learnt, for {@link keepVerdicts}: each test's reads in its unbroken run, undefined where the run's record did not say, and each verdict a run gave. */
export interface Learnt {
  readonly deadline: number;
  readonly canary?: string;
  readonly tests: ReadonlyMap<string, { readonly reads: TestRead | undefined; readonly left?: string }>;
  readonly verdicts: readonly { readonly key: string; readonly test: string; readonly verdict: Verdict; readonly stop?: Stop }[];
}

/** The key a break's verdicts are kept by: its file, the identity of its region, the region's whole text, and the break. */
export function breakKey(file: string, identity: { readonly key: string; readonly digest: string }, text: string, operator: string): string {
  return JSON.stringify([file, identity.key, identity.digest, digestString(text), operator]);
}

/** The verdicts an earlier ask of `ask` kept for `tests`, each answering only while what its test read holds. */
export async function keptVerdicts(ask: KeptAsk, tests: readonly string[]): Promise<Kept> {
  const store = await storeOf(ask);
  const files = new Map<string, Promise<string | undefined>>();
  const holding = new Map<string, { left?: string }>();
  for (const test of tests) {
    const kept = store?.tests[test];
    if (kept !== undefined && (await holds(ask.root, kept.reads, files))) holding.set(test, kept.left === undefined ? {} : { left: kept.left });
  }
  return {
    ...(store === undefined ? {} : { deadline: store.deadline, ...(store.canary === undefined ? {} : { canary: store.canary }) }),
    holding,
    verdict: (key, test) => {
      const kept = store?.verdicts[key]?.[test];
      if (kept === undefined || !holding.has(test) || kept.of !== store!.tests[test]!.of) return undefined;
      return { verdict: kept.verdict, ...(kept.stop === undefined ? {} : { stop: kept.stop }) };
    },
  };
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
  for (const [test, { reads, left }] of learnt.tests) {
    if (reads === undefined) delete tests[test];
    else tests[test] = { reads, ...(left === undefined ? {} : { left }), of: readsDigest(reads) };
  }
  const verdicts: Record<string, Record<string, KeptVerdict & { of: string }>> = {};
  for (const [key, byTest] of Object.entries(store?.verdicts ?? {})) {
    for (const [test, kept] of Object.entries(byTest)) if (kept.of === tests[test]?.of) (verdicts[key] ??= {})[test] = kept;
  }
  for (const { key, test, verdict, stop } of learnt.verdicts) {
    const of = tests[test]?.of;
    if (of !== undefined) (verdicts[key] ??= {})[test] = { verdict, ...(stop === undefined ? {} : { stop }), of };
  }
  const next: Store = { version: VERSION, deadline: learnt.deadline, ...(learnt.canary === undefined ? {} : { canary: learnt.canary }), tests, verdicts };
  await writeCoverageBytes(storePath(ask), new TextEncoder().encode(JSON.stringify(next)));
}

/** The digest naming what a test read: a module its regions key by those regions, so an edit to a region it did not enter leaves the name, and every other file by its text's digest. */
function readsDigest({ preconditions, modules }: TestRead): string {
  return digestString(JSON.stringify([preconditions, modules.map(({ digest, ...read }) => (read.regions === undefined ? { ...read, digest } : read))]));
}

/** One file per ask, apart for each probe recipe, since a recipe cuts its own regions and its runs record under its own identity. */
function storePath({ root, file, command, cwd, policy }: KeptAsk): string {
  const key = [VERSION, instrumentationId('presence'), instrumentationId('entries'), instrumentationId('loads'), file, command, cwd, policy.breaks, policy.thrown];
  return join(cacheRootFor(root), 'proves', `${digestString(JSON.stringify(key)).replaceAll(':', '-')}.json`);
}

async function storeOf(ask: KeptAsk): Promise<Store | undefined> {
  try {
    const store = JSON.parse(await readFile(storePath(ask), 'utf8')) as Store;
    return store.version === VERSION ? store : undefined;
  } catch {
    // None kept yet, or a file that does not read, which keeps nothing.
    return undefined;
  }
}

/** Whether each read still holds in the checkout: every file the test ran under has the text it ran over — the digest is the text's as `readFile` reads it, as a record's is — and every module it entered has its text, or every region the test entered in it. */
async function holds(root: string, { preconditions, modules }: TestRead, files: Map<string, Promise<string | undefined>>): Promise<boolean> {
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
    if (digestString(text) === read.digest) continue;
    if (read.regions === undefined || read.mode === undefined) return false;
    const held = heldIn(text, join(root, read.module), read.mode);
    if (held === undefined || read.regions.some(({ key, digest }) => !held.has(`${key}\0${digest}`))) return false;
  }
  return true;
}

/** The identity of each source region of a file cut as the record's probes cut it: the module's own region holds its lines outside every other. */
function heldIn(text: string, path: string, mode: WalkMode): ReadonlySet<string> | undefined {
  const cut = sourceCut(text, path, mode);
  return cut === undefined ? undefined : new Set(cut.rows.filter((row) => row.source).map((row) => `${regionKey(row)}\0${row.digest}`));
}
