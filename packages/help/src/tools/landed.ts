/**
 * `docs_landed` — what landed on an area over a window: the mainline's
 * first-parent commits that touched its files, the lines more than one of them
 * changed, and the exported names those lines declare.
 *
 * It is evidence the asker reads, and nothing here scores, ranks by risk or
 * asks for a test. Open proposals are `docs_concurrent`'s, and the record's
 * cases are joined by the CLI, which resolves the record `covering` reads.
 */

// compass: variance-authority.report.agent-surface

import { spanOf } from '@variance-authority/core/span';
import type { Tool } from '@variance-authority/mcp/tools';
import { landedChanges, orientAround, type LandedChanges, type LandedRegion } from '@variance-authority/sense';
import { checkoutPath } from '@variance-authority/sense/checkout-path';
import { operatorError } from '../operator.js';
import { selectedMainline } from './concurrent.js';
import { dateOf, twoWeeksBefore } from './containment.js';
import { filesOf } from './orient.js';
import { formatLanded } from './landed-format.js';

/** An area as asked: files or folders from the root — a package is its folder — and the lines of one file when a run was named. */
export interface LandedArea {
  readonly paths: readonly string[];
  /** `<file>:<a>-<b>`: only the regions that meet these lines count. */
  readonly lines?: { readonly file: string; readonly start: number; readonly end: number };
}

/** An exported name whose lines a commit of the window changed. */
export interface ChangedName {
  readonly name: string;
  readonly file: string;
  readonly line: number;
}

/** The source half of the answer. */
export interface Landed extends LandedChanges {
  readonly area: LandedArea;
  /** Absent when no source index was published, so which names the lines declare was not read. */
  readonly names?: readonly ChangedName[];
  /** Files whose changed names are not known: the index kept no exports of them, or more declarations than one reading holds. */
  readonly namesUnknown: readonly string[];
}

/** Lines of declarations read per file: enough for the top level of a long module. */
const DECLARED_LINES = 400;

/**
 * `1d`, `2w`, `1m`: that many days, weeks or calendar months before `now`, read
 * by `spanOf` as `view --since` is. A month back from a day its target month
 * lacks is that month's last day: March 31 less a month is February's end, not
 * the days past it rolled into March.
 */
function spanBefore(said: string, now: Date): string | undefined {
  const span = spanOf(said);
  if (span === undefined) return undefined;
  const { count, unit } = span;
  if (unit !== 'm') {
    const then = new Date(now);
    then.setUTCDate(then.getUTCDate() - count * (unit === 'w' ? 7 : 1));
    return then.toISOString().slice(0, 10);
  }
  const month = now.getUTCFullYear() * 12 + now.getUTCMonth() - count;
  const last = new Date(Date.UTC(Math.floor(month / 12), (month % 12) + 1, 0)).getUTCDate();
  return new Date(Date.UTC(Math.floor(month / 12), month % 12, Math.min(now.getUTCDate(), last))).toISOString().slice(0, 10);
}

/** The first day of the window: a date, a span back from today, or two weeks when none is said. */
export function windowStart(said: unknown, now: Date): string {
  if (typeof said !== 'string') return twoWeeksBefore(now);
  return spanBefore(said, now) ?? (/^\d/u.test(said) && !/^\d+[a-z]+$/u.test(said) ? dateOf(said) : refuseWindow(said));
}

function refuseWindow(said: string): never {
  throw operatorError(`\`--after\` takes a date as YYYY-MM-DD, or a span back from today such as \`1d\`, \`1w\` or \`1m\`, not \`${said}\``);
}

/** The area `input` names: `files`, files or folders, or the lines of one file as `<path>:<a>-<b>`. */
export function areaOf(input: Readonly<Record<string, unknown>>): LandedArea {
  const files = filesOf(input);
  if (files.length === 0) throw operatorError('`landed` asks about an area: name its files or folders with `--files`; a package is its folder.');
  const ranged = files.map((said) => /^(.+):(\d+)(?:-(\d+))?$/u.exec(said));
  const runs = ranged.filter((match) => match !== null);
  if (runs.length > 1 || (runs.length === 1 && files.length > 1)) throw operatorError('`landed` takes lines of one file alone, as `--files <path>:<a>-<b>`; several files are asked whole.');
  const [run] = runs;
  if (run === undefined) return { paths: files };
  const [start, end] = [Number(run[2]), Number(run[3] ?? run[2])];
  if (start < 1 || end < start) throw operatorError(`\`${files[0]!}\` names no run of lines: it is \`<path>:<first>-<last>\`, counting from 1.`);
  return { paths: [run[1]!], lines: { file: run[1]!, start, end } };
}

/** `area` spelled as git and the record spell its files: from `root`, with `/`; a path outside the checkout is refused. */
function inCheckout(root: string, area: LandedArea): LandedArea {
  const spelled = (asked: string): string => {
    const path = checkoutPath(root, asked);
    if ('outside' in path) throw operatorError(path.outside);
    return path.path;
  };
  const paths = area.paths.map(spelled);
  return area.lines === undefined ? { paths } : { paths, lines: { ...area.lines, file: paths[0]! } };
}

/** What landed on the area `input` names, on `mainline`, since the window's first day. */
export function landedOf(root: string, input: Readonly<Record<string, unknown>>, mainline: string, now = new Date()): Landed {
  const area = inCheckout(root, areaOf(input));
  const after = windowStart(input['after'], now);
  let read: LandedChanges;
  try {
    read = landedChanges(root, mainline, after, area.paths);
  } catch (error) {
    throw operatorError(
      `unavailable: git could not read \`${mainline}\`'s history here: ${error instanceof Error ? error.message : String(error)}. ` +
        'Fetch, and set it with `git remote set-head origin --auto` if the clone has none.',
      { cause: error },
    );
  }
  const lines = area.lines;
  // A run that crosses the asked lines' edge counts only inside them.
  const regions = lines === undefined
    ? read.regions
    : read.regions
        .filter((one) => one.file === lines.file && one.start <= lines.end && lines.start <= one.end)
        .map((one) => ({ ...one, start: Math.max(one.start, lines.start), end: Math.min(one.end, lines.end) }));
  const kept = new Set(regions.flatMap(({ commits }) => commits));
  const commits = lines === undefined ? read.commits : read.commits.filter(({ commit }) => kept.has(commit));
  return { ...read, commits, regions, area, ...namesOf(root, regions) };
}

/** The exported top-level declarations whose lines meet a region: one that holds a region's edge, or starts inside one. */
function namesOf(root: string, regions: readonly LandedRegion[]): Pick<Landed, 'names' | 'namesUnknown'> {
  const files = [...new Set(regions.map(({ file }) => file))];
  if (files.length === 0) return { names: [], namesUnknown: [] };
  const edges = regions.flatMap(({ file, start, end }) => [{ file, line: start }, ...(end === start ? [] : [{ file, line: end }])]);
  const none = { rows: 0, names: 0 };
  const { declarations, lines } = orientAround(root, files, none, none, DECLARED_LINES, edges);
  if (declarations === undefined) return { namesUnknown: [] };
  const names = new Map<string, ChangedName>();
  for (const file of declarations) {
    const exported = file.declarations.filter((one) => one.exported === true);
    const within = regions.filter((region) => region.file === file.file);
    const held = (lines ?? []).filter((one) => one.file === file.file && !one.changed).flatMap((one) => one.holders.filter(({ depth }) => depth === 0));
    for (const one of exported) {
      const starts = within.some(({ start, end }) => start <= one.line && one.line <= end);
      if (starts || held.some((holder) => holder.name === one.name && holder.line === one.line)) names.set(`${file.file}:${one.name}`, { name: one.name, file: file.file, line: one.line });
    }
  }
  return { names: [...names.values()], namesUnknown: declarations.filter(({ exportsKept, read, more }) => !exportsKept || !read || more > 0).map(({ file }) => file) };
}

/** Typed over nothing, like `docs_containment`: the checkout is the one the host names on the call. */
export const landed: Tool<unknown> = {
  name: 'docs_landed',
  description:
    'What landed on an area over a window: the mainline\'s first-parent commits that touched it, the lines ' +
    'several changed, and the exported names they declare. Evidence, not a verdict; reads git and the index.',
  inputSchema: {
    type: 'object',
    properties: {
      files: { type: 'array', items: { type: 'string' }, description: 'Files or folders, or one `<path>:<a>-<b>`.' },
      after: { type: 'string', description: 'Optional. YYYY-MM-DD, or 1d, 1w, 1m back; two weeks when not said.' },
    },
    required: ['files'],
    additionalProperties: false,
  },

  run: (_subject, input, invocation) => {
    const root = invocation?.root;
    if (root === undefined) throw new Error('`docs_landed` reads the history of a checkout, and this host named none');
    return formatLanded(landedOf(root, input, selectedMainline('docs_landed', invocation)));
  },
};
