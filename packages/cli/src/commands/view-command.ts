// compass: variance-authority.reach.crossings
/**
 * `variance view`: the recording and the checkout's packages as one page to explore.
 *
 * It reads the record and the code map and writes a file; nothing runs. Opening the page is the
 * person's: the command prints where it is.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { digestFileName, digestString } from '@variance-authority/core/format';
import { machinesBeside } from '@variance-authority/sense';
import { attemptsKept, cacheRootFor, caseSectionsOf, declaredSuites, nearestRecord, rawRecord, recordedCommit } from '@variance-authority/sense/test-selection';
import { OperatorError } from '../exit.js';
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
import { mapFrom } from './view-map-from.js';
import { placedModules, viewMap } from './view-map-read.js';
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

/** The page's path on stdout. */
export async function viewOutput(parsed: ParsedView, cwd: string, here: ViewHere = {}): Promise<{ readonly out: string; readonly err: string }> {
  const { suite, recording, looked, declared } = chosen(cwd, parsed.suite);
  const whole = viewMap(cwd);
  const map = parsed.from === undefined ? whole : await mapFrom(cwd, whole, parsed.from);
  const selected = await selectMainline(cwd);
  const line = mainlineRead(selected);
  const change = await readChange(cwd, line, whole);
  const since = parsed.since ?? VIEW_SINCE_DEFAULT;
  const now = here.now ?? Date.now();
  const landed = readLanded(cwd, line, now - since, whole);
  const concurrent = parsed.concurrent === true ? { concurrent: await readConcurrent(cwd, line, now, whole) } : {};
  const scope = 'scope' in map ? map.scope : undefined;
  const name = scope === undefined ? 'variance-view.html' : `variance-view-${digestFileName(digestString(scope.from))}.html`;
  const path = resolve(cwd, cacheRootFor(cwd), name);
  const write = (carried: Omit<Carried, 'map' | 'change' | 'landed' | 'concurrent' | 'code'>): { readonly out: string; readonly err: string } => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, viewPage({ ...carried, map, change, landed, ...concurrent, code: code() }));
    return { out: `${path}\n`, err: '' };
  };
  if (recording === undefined) {
    const nothing = `nothing is recorded at ${looked.join(', ')}`;
    // A suite asked for by name is asked for its record, which the map is not.
    if (parsed.suite !== undefined) throw new OperatorError(`view: ${nothing}`);
    if ('unread' in map) throw new OperatorError(`view: ${nothing}, and ${map.unread}`);
    return { ...write({}), err: `view: ${nothing}; the page holds the Map alone\n` };
  }
  const record = readFileSync(recording);
  const history = await historyFor(cwd, selected, since, here);
  const ran = machinesBeside(recording, await recordedCommit(recording));
  const { attempts, index } = caseSectionsOf(record);
  const under = placedModules(map, record, whole);
  const [own, grades] = await Promise.all([readOwn(cwd, declared, whole), readGrades(cwd, declared, whole)]);
  return write({ ...(suite === undefined ? {} : { suite }), record: { recording, size: record.length, packed: gzipSync(rawRecord(record)), attempts: attemptsKept(attempts, index) }, tests: gzipSync(JSON.stringify(readTests(declared, whole))), own, grades, history, ...(under === undefined ? {} : { under }), ...(ran === undefined ? {} : { ran }) });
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
function chosen(root: string, suite: string | undefined): { readonly suite?: string; readonly recording?: string; readonly looked: readonly string[]; readonly declared: readonly Located[] } {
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
  return { ...asked.find((held) => existsSync(held.recording)), looked: asked.map((held) => held.recording), declared: suites === undefined ? every : nearestFirst(suites).map(({ name }) => located(name)) };
}

/** The page's code, bundled by the package's build. */
function code(): string {
  const at = [new URL('./view.bundle.js', import.meta.url), new URL('../../dist/commands/view.bundle.js', import.meta.url)]
    .map((url) => fileURLToPath(url))
    .find((file) => existsSync(file));
  if (at === undefined) throw new Error('view: view.bundle.js is missing from the built package');
  return readFileSync(at, 'utf8');
}
