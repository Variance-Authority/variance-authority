// compass: variance-authority.reach.crossings
/** Assemble the record and Map data common to a saved report and a live session. */

import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { PlacedModules, ViewMap } from '@variance-authority/report/map';
import { gzipSync } from 'node:zlib';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { machinesBeside } from '@variance-authority/sense/recorded';
import { attemptsKept, caseSectionsOf, rawRecord } from '@variance-authority/sense/cases';
import { declaredSuites } from '@variance-authority/sense/suites';
import { nearestRecord } from '@variance-authority/sense/mainline';
import { recordedCommit } from '@variance-authority/sense/coverage';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import { manifestName } from '../package-home.js';
import { keptInOrder, lineCellOf, READ_REUSE_MS } from '../share-lines.js';
import { VIEW_SINCE_DEFAULT, type ParsedView } from '../view-args.js';
import { nearestFirst } from './covering-read.js';
import { mainlineRead, selectMainline, SHARE_UNPARSED, type MainlineSelection } from './mainline-selected.js';
import { describeMiss } from './share.js';
import { readChange } from './view-change-read.js';
import { readConcurrent } from './view-concurrent-read.js';
import { readLanded } from './view-landed-read.js';
import { historyOf } from './view-history.js';
import type { History } from './view-history-tables.js';
import { readExecutionIndex, type ReadIndex } from './execution-input.js';
import { placedEvery, readEvery } from './view-every-read.js';
import { placedModules } from './view-map-read.js';
import { readGrades } from './view-grades-read.js';
import { readOwn, type Located } from './view-own-read.js';
import { readTests } from './view-tests-read.js';
import { viewPage, type Carried } from './view-page.js';

/** What the command is told while it works, and when it is. */
export interface ViewHere {
  /** A line for the person waiting, written as it happens. */
  readonly progress?: (line: string) => void;
  readonly now?: number;
}

/** The graph drawn by a view and the recorded files placed against that graph. */
export interface MapSelection {
  readonly map: ViewMap;
  readonly under?: PlacedModules['under'];
}

/** Read the page's common data once, keeping the recorded files available for each Map. */
export async function readView(parsed: ParsedView, cwd: string, whole: ViewMap, here: ViewHere = {}) {
  const { first, looked, declared } = chosen(cwd, parsed.suite);
  const selected = await selectMainline(cwd);
  const line = mainlineRead(selected);
  const change = await readChange(cwd, line, whole);
  const since = parsed.since ?? VIEW_SINCE_DEFAULT;
  const now = here.now ?? Date.now();
  const landed = readLanded(cwd, line, now - since, whole);
  const concurrent = parsed.concurrent === true ? { concurrent: await readConcurrent(cwd, line, now, whole) } : {};
  const project = manifestName(repositoryRoot(cwd));
  const prepared = (carried: Omit<Carried, 'project' | 'map' | 'change' | 'landed' | 'concurrent' | 'code' | 'under' | 'live'>, err: string, place: (map: ViewMap) => MapSelection['under'] = () => undefined) => {
    const script = code();
    const select = (map: ViewMap): MapSelection => {
      const under = place(map);
      return { map, ...(under === undefined ? {} : { under }) };
    };
    return {
      err,
      select,
      page: (map: ViewMap, live?: Carried['live']) => viewPage({
        ...carried, project, ...select(map), change, landed, ...concurrent, code: script, live,
      }),
    };
  };
  if (first === undefined) {
    const nothing = `nothing is recorded at ${looked.join(', ')}`;
    // A suite asked for by name is asked for its record, which the map is not.
    if (parsed.suite !== undefined) throw new OperatorError(`view: ${nothing}`);
    if ('unread' in whole) throw new OperatorError(`view: ${nothing}, and ${whole.unread}`);
    return prepared({}, `view: ${nothing}; the page holds the Map alone\n`);
  }
  const history = await historyFor(cwd, selected, since, here);
  const read = readOnce();
  const [own, grades, together] = await Promise.all([
    readOwn(cwd, declared, whole, read), readGrades(cwd, declared, whole, read), parsed.suite === undefined ? readEvery(cwd, declared, first, read) : undefined,
  ]);
  const beside = { tests: gzipSync(JSON.stringify(readTests(declared, whole))), own, grades, history };
  if (together !== undefined && 'every' in together) {
    const { every } = together;
    return prepared({ every: gzipSync(JSON.stringify(every)), ...beside }, '', (map) => placedEvery(map, every, whole));
  }
  // The first record on disk may be damaged where another reads.
  const { suite, recording } = together?.only ?? first;
  const left = together === undefined || together.left.length === 0 ? {} : { left: together.left };
  const record = readFileSync(recording);
  const ran = machinesBeside(recording, await recordedCommit(recording));
  const { attempts, index } = sectionsOf(recording, record);
  return prepared({ ...(suite === undefined ? {} : { suite }), record: { recording, size: record.length, packed: gzipSync(rawRecord(record)), attempts: attemptsKept(attempts, index) }, ...left, ...beside, ...(ran === undefined ? {} : { ran }) }, '', (map) => placedModules(map, record, whole));
}

/** The case sections of `record`, or which record to make again. */
function sectionsOf(recording: string, record: Uint8Array): ReturnType<typeof caseSectionsOf> {
  try {
    return caseSectionsOf(record);
  } catch (error) {
    throw new OperatorError(`view: the record at ${recording} could not be read, so record the suite again: ${messageOf(error)}`);
  }
}

/** Each record's case index, read once however many counts ask for it. */
function readOnce(): ReadIndex {
  const held = new Map<string, ReturnType<ReadIndex>>();
  return (file) => {
    const kept = held.get(file) ?? readExecutionIndex(file);
    held.set(file, kept);
    return kept;
  };
}

const NO_SHARE: History = { unread: 'no share is configured, so no mainline record is kept' };

/** The series of the mainline this checkout reads, from the share the root config names, or why there is none. */
async function historyFor(cwd: string, selected: MainlineSelection | { readonly unconfigured: string }, since: number, here: ViewHere): Promise<History> {
  if ('unconfigured' in selected) return SHARE_UNPARSED;
  if (selected.share === undefined) return NO_SHARE;
  // A configured share is a cell or the miss that says why not; `lineCellOf` answers nothing only where none is.
  const cell = (await lineCellOf({ share: selected.share, cacheRoot: selected.cacheRoot }, { cwd, reuseMs: READ_REUSE_MS }))!;
  if ('kind' in cell) return { unread: `the share could not be opened: ${describeMiss(cell)}` };
  if (selected.named === undefined) return { unread: 'no mainline could be chosen for this checkout' };
  const mainline = selected.named.name;
  const share = selected.share;
  return historyOf(cell, mainline, {
    since,
    now: here.now ?? Date.now(),
    cacheDir: selected.cacheRoot,
    order: (kept, opens) => keptInOrder({ share }, mainline, kept, opens, cwd),
    ...(here.progress === undefined ? {} : { progress: here.progress }),
  });
}

/** The suite asked for, or the first whose record is on disk, everywhere one was looked for, and where every declared suite's would be, the nearest kind first as `grow` reads them; each is located, none is read. */
function chosen(root: string, suite: string | undefined): { readonly first?: Located | undefined; readonly looked: readonly string[]; readonly declared: readonly Located[] } {
  const suites = declaredSuites(root);
  const declared = suites?.map((held) => held.name);
  if (suite !== undefined && declared !== undefined && !declared.includes(suite)) {
    throw new OperatorError(`view: no suite is declared as ${suite}; the config declares ${declared.join(', ')}`);
  }
  const located = (name: string | undefined): Located => ({
    ...(name === undefined ? {} : { suite: name }),
    recording: nearestRecord(root, name === undefined ? {} : { suite: name }).file,
  });
  const every = (declared ?? [suite]).map(located);
  const asked = suite === undefined ? every : every.filter((held) => held.suite === suite);
  return { first: asked.find((held) => existsSync(held.recording)), looked: asked.map((held) => held.recording), declared: suites === undefined ? every : nearestFirst(suites).map(({ name, kind }) => ({ ...located(name), kind })) };
}

/** The page's code, bundled by the package's build. */
function code(): string {
  const at = [new URL('./view.bundle.js', import.meta.url), new URL('../../dist/commands/view.bundle.js', import.meta.url)]
    .map((url) => fileURLToPath(url))
    .find((file) => existsSync(file));
  if (at === undefined) throw new Error('view: view.bundle.js is missing from the built package');
  return readFileSync(at, 'utf8');
}
