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

import type { Tool } from '@variance-authority/mcp/tools';
import { landedChanges, orientAround, type LandedChanges, type LandedRegion, type LandedRemoval } from '@variance-authority/sense';
import { checkoutPath } from '@variance-authority/sense/checkout-path';
import { operatorError } from '../operator.js';
import { selectedMainline } from './concurrent.js';
import { filesOf } from './orient.js';
import { formatLanded } from './landed-format.js';
import { WINDOW_SCHEMA, windowStart } from './window.js';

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
  /** Of lines asked, the asked file's removals whose place is not known: each commit is listed, as its lines may have been among them. */
  readonly unplaced: readonly LandedRemoval[];
}

/** Lines of declarations read per file: enough for the top level of a long module. */
const DECLARED_LINES = 400;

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
  const asked = withinLines(read, area.lines);
  return { ...read, ...asked, area, ...namesOf(root, asked.regions) };
}

/** The regions and commits of `read` the asked lines keep, and the removals and binary files among them whose place is not known; the whole reading when no lines were asked. */
function withinLines(read: LandedChanges, lines: LandedArea['lines']): Pick<Landed, 'commits' | 'regions' | 'unplaced' | 'binary'> {
  if (lines === undefined) return { commits: read.commits, regions: read.regions, unplaced: [], binary: read.binary };
  // A run that crosses the asked lines' edge counts only inside them.
  const regions = read.regions
    .filter((one) => one.file === lines.file && one.start <= lines.end && lines.start <= one.end)
    .map((one) => ({ ...one, start: Math.max(one.start, lines.start), end: Math.min(one.end, lines.end) }));
  // A commit that only removed lines is kept when they stood inside the asked lines or at their edge, or when where they stood is not known.
  const removed = read.removals.filter(({ file, after: at }) => file === lines.file && (at === undefined || (lines.start - 1 <= at && at <= lines.end)));
  // A commit that wrote lines in the asked file is kept when the checkout holds it as binary: where they stand is not known.
  const binary = read.binary.filter(({ file }) => file === lines.file);
  const kept = new Set([...regions.flatMap(({ commits }) => commits), ...removed.map(({ commit }) => commit), ...binary.map(({ commit }) => commit)]);
  return { commits: read.commits.filter(({ commit }) => kept.has(commit)), regions, unplaced: removed.filter(({ after: at }) => at === undefined), binary };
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
      after: WINDOW_SCHEMA,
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
