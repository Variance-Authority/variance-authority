// compass: variance-authority/runtime/attention
/**
 * What a change moved, in words. `covering-motion.ts` compares the two records;
 * this says the regions and the cases it found, for a terminal and for a review.
 */

import type { ExecutionTest } from '@variance-authority/sense/execution';
import type { MovedRegion } from '@variance-authority/sense/cases';
import type { CoveringMotion } from './covering-motion.js';
import { functionOf, regionKind } from './review-scope.js';

/**
 * The motion, in words, after the answer it was compared for. Cases are named
 * by id unless the caller numbers them. Given `listed`, no more than that many
 * regions and that many test files are listed, and the rest are counted.
 */
export function motionText(
  motion: CoveringMotion | undefined,
  named: (tests: readonly ExecutionTest[]) => string = casesByFile,
  listed = Infinity,
): readonly string[] {
  if (motion === undefined) return [];
  const { base, moved } = motion;
  const at = base.at === undefined ? '' : ` at ${base.at.slice(0, 12)}`;
  const against = base.kind === 'before' ? `the run before it${at}` : `${base.from}${at}`;
  const unwritten: string[] = motion.unwritten === undefined || motion.unwritten.length === 0
    ? []
    : [`Not compared, no case index was written at this commit for: ${listedOf(motion.unwritten, listed, 'test file')}.`];
  if (motion.unbased !== undefined && motion.unbased.length > 0) {
    unwritten.push(`Not compared, no case of these was recorded before this commit's first run: ${listedOf(motion.unbased, listed, 'test file')}.`);
  }
  if (motion.undiffed !== undefined) return ['', `Not compared: ${motion.undiffed}`, ...unwritten];
  if (motion.lastRunUnread !== undefined) {
    return ['', `Not compared: ${motion.lastRunUnread} could not be read, so which test files a run at this commit wrote to the case index is not known.`];
  }
  if (moved === undefined) {
    if (unwritten.length > 0) return ['', ...unwritten];
    // The runs at this commit were asked, and every file they ran either wrote
    // nothing to compare or has no case at all: there is no motion to report.
    return motion.unwritten === undefined ? ['', `Nothing to compare: ${base.kind === 'before' ? 'the run before it' : base.from} holds none of these cases.`] : [];
  }
  const lines = [''];
  if (base.leftOut !== undefined && base.leftOut.length > 0) {
    lines.push(
      `Left out, changed on the base's branch between ${base.at!.slice(0, 12)} and the merge base ${
        base.mergeBase!.slice(0, 12)
      }: ${base.leftOut.join(', ')}.`,
    );
  }
  const { counts, unplaced } = moved;
  if (moved.regions.length === 0) lines.push(`Against ${against}, no region ${unplaced.length === 0 ? '' : 'is known to have '}moved.`);
  else {
    const said = (['lost', 'hidden', 'thinned', 'gained'] as const)
      .filter((motion) => counts[motion] > 0)
      .map((motion) => `${counts[motion]} ${motion}`);
    lines.push(`Against ${against}: ${said.join(', ')}.`);
    for (const region of moved.regions.slice(0, listed)) {
      const why = region.motion === 'gained'
        ? `now ${named(region.now)}`
        : region.motion === 'thinned'
          ? `was ${region.before.length} cases, now only ${named(region.now)}`
          : region.motion === 'lost'
            ? `was ${named(region.before)}`
            : region.stopped === undefined
              ? `was ${named(region.before)}; a case that could have reached it stopped, and the record cannot say which`
              : `was ${named(region.before)}; stopped: ${named(region.stopped)}`;
      lines.push(`  ${region.motion.padEnd(8)} ${place(region)} — ${why}`);
    }
    lines.push(...notListed(moved.regions.length - listed, 'region'));
  }
  for (const test of moved.testFiles.slice(0, listed)) {
    const reach = [
      ...(test.entered.length === 0 ? [] : [`now enters ${functionsIn(test.entered)}`]),
      ...(test.left.length === 0 ? [] : [`no longer enters ${functionsIn(test.left)}`]),
    ];
    lines.push(`${test.file} ${reach.join(', and ')}.`);
  }
  lines.push(...notListed(moved.testFiles.length - listed, 'test file'));
  const renumbered = moved.renumbered?.length ?? 0;
  if (renumbered > 0) {
    lines.push(`${renumbered} region${renumbered === 1 ? '' : 's'} renumbered by an edit beside ${
      renumbered === 1 ? 'it' : 'them'
    } kept the same cases, so ${renumbered === 1 ? 'it is' : 'they are'} not counted as moved.`);
  }
  const mismatched = moved.mismatched ?? [];
  if (mismatched.length > 0) {
    lines.push(`Not compared, ${mismatched.length} base row${mismatched.length === 1 ? '' : 's'} the diff put on a region of another path that no edit explains:`);
    for (const row of mismatched.slice(0, listed)) {
      lines.push(`  ${place(row)} ${row.path} — now on ${row.now.startLine}-${row.now.endLine} ${row.now.path}`);
    }
    lines.push(...notListed(mismatched.length - listed, 'row'));
  }
  if (unplaced.length > 0) {
    lines.push(`Not compared, ${unplaced.length} base region${unplaced.length === 1 ? '' : 's'} edited where the diff does not say which region ${unplaced.length === 1 ? 'it is' : 'each is'} now:`);
    for (const row of unplaced.slice(0, listed)) lines.push(`  ${place(row)} — ${row.before.length === 0 ? 'no case ran it; one runs a region it may be now' : `was ${named(row.before)}`}`);
    lines.push(...notListed(unplaced.length - listed, 'region'));
  }
  const carried = (moved.unmeasured ?? []).filter((region) => region.before.length > 0);
  if (carried.length > 0) {
    lines.push(`Not measured, ${carried.length} region${carried.length === 1 ? '' : 's'} with a case that has not run since code in that file changed:`);
    for (const region of carried.slice(0, listed)) {
      lines.push(`  ${place(region)} — was ${named(region.before)}${region.unknown === undefined ? '' : `, maybe ${named(region.unknown)}`}`);
    }
    lines.push(...notListed(carried.length - listed, 'region'));
  }
  const unknown = (moved.unmeasured ?? []).filter((region) => region.before.length === 0);
  if (unknown.length > 0) {
    lines.push(`Not measured at the base, ${unknown.length} region${unknown.length === 1 ? '' : 's'} with a case that had not run since code in that file changed:`);
    for (const region of unknown.slice(0, listed)) {
      lines.push(`  ${place(region)} — maybe ${named(region.unknown!)}, now ${named(region.now)}`);
    }
    lines.push(...notListed(unknown.length - listed, 'region'));
  }
  if (moved.unread.length > 0) lines.push(`Not compared, the current record has no row for: ${listedOf(moved.unread, listed, 'file')}.`);
  if (motion.unmeasured !== undefined && motion.unmeasured.length > 0) {
    lines.push(`Not compared, the cases before were recorded over another text than ${base.at!.slice(0, 12)} holds: ${
      listedOf(motion.unmeasured, listed, 'file')
    }.`);
  }
  for (const { file, why } of motion.unreadText ?? []) lines.push(`Not compared, ${file}: ${why}`);
  lines.push(...unwritten);
  return lines;
}

/**
 * The line that counts what a bounded list left out, and says where it is
 * listed. Plain text, because the markdown sets these lines in a code block.
 * `which` follows the noun, where two lists of the same noun sit side by side.
 */
export function notListed(more: number, noun: string, which = ''): readonly string[] {
  if (more <= 0) return [];
  return [`... and ${more} more ${noun}${more === 1 ? '' : 's'}${which}, not listed here; --format json lists every one.`];
}

/** Names in one line, no more than `listed` of them, and the rest counted. */
function listedOf(names: readonly string[], listed: number, noun: string): string {
  const more = names.length - listed;
  if (more <= 0) return names.join(', ');
  return `${names.slice(0, listed).join(', ')}, and ${more} more ${noun}${more === 1 ? '' : 's'}, which --format json lists`;
}

/** How many functions a list of regions sits in: a function counts once however many of its branches are listed. */
const NAMED_FUNCTIONS = 4;

/**
 * The regions a test file's reach gained or lost, said as the functions they
 * sit in, file by file: `native` and its branches are one function, and the
 * region count follows in brackets. A module's own top level is named so. Above
 * {@link NAMED_FUNCTIONS} they are only counted, unless `each` asks for the
 * first of them by name, and then a method is named apart from its class.
 */
export function functionsIn(regions: readonly MovedRegion[], each = false): string {
  if (regions.length === 0) return 'nothing';
  const byFile = new Map<string, Set<string>>();
  for (const region of regions) {
    const name = each && region.name !== '' ? region.name : functionOf(region);
    const held = byFile.get(region.file);
    if (held === undefined) byFile.set(region.file, new Set([name]));
    else held.add(name);
  }
  const functions = [...byFile.values()].reduce((sum, names) => sum + names.size, 0);
  const count = `${regions.length} region${regions.length === 1 ? '' : 's'}`;
  const more = functions - NAMED_FUNCTIONS;
  if (more > 0 && !each) return `${functions} functions in ${byFile.size} file${byFile.size === 1 ? '' : 's'} (${count})`;
  let left = NAMED_FUNCTIONS;
  const said = [...byFile].flatMap(([file, names]) => {
    const listed = [...names].slice(0, left);
    left -= listed.length;
    return listed.length === 0 ? [] : [`${listed.join(', ')} in ${file}`];
  }).join('; ');
  return `${said}${more > 0 ? ` and ${more} more function${more === 1 ? '' : 's'}` : ''} (${count})`;
}

/** Cases by id when there are two or fewer, and otherwise counted by the test file they are in. */
function casesByFile(tests: readonly ExecutionTest[]): string {
  if (tests.length <= 2) return tests.map((test) => test.id).join(', ');
  const files = new Map<string, number>();
  for (const test of tests) files.set(test.file, (files.get(test.file) ?? 0) + 1);
  return `${tests.length} cases in ${files.size} test file${files.size === 1 ? '' : 's'}: ${
    [...files].map(([file, cases]) => `${file} (${cases})`).join(', ')
  }`;
}

function place(region: MovedRegion): string {
  return `${region.file} ${region.startLine}-${region.endLine} ${regionKind(region)}`;
}
